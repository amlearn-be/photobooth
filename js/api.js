// Accès à Supabase avec fetch, sans bibliothèque : fonctions, tables, fichiers, compte.
import { CONFIG } from './config.js';

export const configure = () => Boolean(CONFIG.urlSupabase && CONFIG.clePublique);
const base = () => CONFIG.urlSupabase.replace(/\/+$/, '');

export class ErreurApi extends Error {
  constructor(message, statut, corps) {
    super(message);
    this.statut = statut;
    this.corps = corps;
  }
  /** Vrai pour une panne passagère : on réessaiera. Faux pour un refus du serveur. */
  get passagere() {
    return this.statut === 0 || this.statut >= 500 || [401, 404, 408, 429].includes(this.statut);
  }
}

// ---------------------------------------------------------------- compte administrateur

const CLE_SESSION = 'photobooth_session';
let session = null;

function garderSession(d) {
  session = {
    jeton: d.access_token,
    rafraichir: d.refresh_token,
    expire: Date.now() + (d.expires_in || 3600) * 1000,
    id: d.user?.id || session?.id,
    email: d.user?.email || session?.email,
  };
  try { sessionStorage.setItem(CLE_SESSION, JSON.stringify(session)); } catch { /* navigation privée */ }
}

export function restaurerSession() {
  try { session = JSON.parse(sessionStorage.getItem(CLE_SESSION)); } catch { session = null; }
  return session;
}

export const compte = () => session;

export function oublierSession() {
  session = null;
  try { sessionStorage.removeItem(CLE_SESSION); } catch { /* rien à effacer */ }
}

export async function connecter(email, motDePasse) {
  oublierSession();
  garderSession(await requete('/auth/v1/token?grant_type=password', { methode: 'POST', corps: { email, password: motDePasse }, anonyme: true }));
}

let renouvellement = null;

async function renouveler() {
  try {
    garderSession(await requete('/auth/v1/token?grant_type=refresh_token', { methode: 'POST', corps: { refresh_token: session.rafraichir }, anonyme: true }));
  } catch (e) {
    // Seul un vrai refus ferme la session ; une panne passagère se réessaie.
    if (![400, 401, 403].includes(e.statut)) return;
    oublierSession();
    throw new ErreurApi('session_expiree', 403);
  }
}

async function jetonCourant() {
  if (!session) return CONFIG.clePublique;
  if (session.expire - Date.now() < 60000) {
    // Un seul renouvellement, attendu par toutes les requêtes en cours.
    renouvellement ||= renouveler().finally(() => { renouvellement = null; });
    await renouvellement;
  }
  return session?.jeton || CONFIG.clePublique;
}

// ---------------------------------------------------------------- requête

async function requete(chemin, { methode = 'GET', corps, entetes = {}, delai = 20000, anonyme = false } = {}) {
  // Sans compte, la clé publique va aussi dans Authorization, comme dans la bibliothèque de Supabase.
  // Leur documentation conseille apikey seul : essayé sur le vrai projet, les deux marchent.
  const jeton = anonyme ? CONFIG.clePublique : await jetonCourant();
  const h = { apikey: CONFIG.clePublique, Authorization: `Bearer ${jeton}`, ...entetes };
  const options = { method: methode, headers: h, cache: 'no-store', signal: AbortSignal.timeout(delai) };
  if (corps instanceof FormData) options.body = corps;
  else if (corps !== undefined) {
    h['Content-Type'] = 'application/json';
    options.body = JSON.stringify(corps);
  }

  let reponse, texte;
  try {
    reponse = await fetch(base() + chemin, options);
    texte = await reponse.text();
  } catch {
    throw new ErreurApi('reseau', 0);
  }
  let donnees = null;
  if (texte) {
    try { donnees = JSON.parse(texte); } catch { donnees = texte; }
  }
  if (!reponse.ok) {
    const message = donnees?.message || donnees?.error_description || donnees?.msg || donnees?.error || `erreur ${reponse.status}`;
    throw new ErreurApi(message, reponse.status, donnees);
  }
  return donnees;
}

export const rpc = (nom, args) => requete(`/rest/v1/rpc/${nom}`, { methode: 'POST', corps: args });

// ---------------------------------------------------------------- tables (administration)

const AVEC_RETOUR = { Prefer: 'return=representation' };
export const lire = (table, filtre) => requete(`/rest/v1/${table}?${filtre}`);
export const inserer = async (table, ligne) =>
  (await requete(`/rest/v1/${table}`, { methode: 'POST', corps: ligne, entetes: AVEC_RETOUR }))[0];
export const modifier = (table, filtre, champs) =>
  requete(`/rest/v1/${table}?${filtre}`, { methode: 'PATCH', corps: champs, entetes: AVEC_RETOUR });
export const supprimer = (table, filtre) =>
  requete(`/rest/v1/${table}?${filtre}`, { methode: 'DELETE', entetes: AVEC_RETOUR });

/** Lit toutes les lignes, par paquets de 1000 (limite par défaut de Supabase). */
export async function lireTout(table, filtre) {
  const lignes = [];
  for (;;) {
    const paquet = await lire(table, `${filtre}&limit=1000&offset=${lignes.length}`);
    lignes.push(...paquet);
    if (paquet.length < 1000) return lignes;
  }
}

// ---------------------------------------------------------------- fichiers

export async function deposer(bucket, chemin, blob) {
  const corps = new FormData();
  // Une heure de cache au plus : une photo effacée ne doit pas rester servie longtemps.
  corps.append('cacheControl', '3600');
  corps.append('', blob);
  try {
    await requete(`/storage/v1/object/${bucket}/${chemin}`, { methode: 'POST', corps, entetes: { 'x-upsert': 'false' }, delai: 90000 });
  } catch (e) {
    // Déjà arrivé lors d'un essai précédent dont la réponse s'est perdue.
    if (e.statut === 409 || e.corps?.statusCode === '409' || e.corps?.error === 'Duplicate') return;
    throw e;
  }
}

export const retirer = (bucket, chemins) =>
  requete(`/storage/v1/object/${bucket}`, { methode: 'DELETE', corps: { prefixes: chemins } });

export const urlPublique = (bucket, chemin) => `${base()}/storage/v1/object/public/${bucket}/${chemin}`;

/** Noms des fichiers d'un dossier (100 au plus par appel), réservé à l'administrateur. */
export const lister = async (bucket, dossier) =>
  (await requete(`/storage/v1/object/list/${bucket}`, { methode: 'POST', corps: { prefix: dossier, limit: 100, offset: 0 } })).map((f) => f.name);
