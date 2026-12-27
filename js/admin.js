// Administration : événements, réglages, cadres, codes, photos, effacement.
import * as api from './api.js';
import { composer, couleursDe, silhouettes, TAILLES, ZONE_MODELE } from './montage.js';
import { zip } from './zip.js';
import { FONDS_LOGO, plaqueBlanche, retirerFondBlanc, cadrer, analyser } from './logo.js';
import { completer, reglagesDuProfil, texteInformation, texteBorne, dateFrancaise, FORMATS, THEMES, CADRES, PROFILS, MAX_CADRES, MAX_PARTENAIRES, TYPES_MODELE, MODES_LOGO } from './reglages.js';
import { insecables } from './langues.js';
import { $, $$, el, icone, accorder, pause, LOGOS, LOGOS_CADRE, LOGOS_CLAIRS, adresseDuSite, dessinerQR, telecharger, confirmerDeuxFois } from './commun.js';

const PAR_PAGE = 48;
const STOCKAGE = 1024; // Mo offerts par Supabase
const formulaire = $('#onglet-reglages');
const champ = (nom) => formulaire.elements.namedItem(nom);

let evenement = null;   // événement ouvert
let captures = [];      // ses photos reçues
let attendues = 0;
let telechargees = new Set(); // photos présentes dans le dernier ZIP
let zipEnCours = false;
let montrees = PAR_PAGE;

/** Refus expliqué à l'organisateur, sans l'habillage d'une panne. */
class Refus extends Error {}

// ---------------------------------------------------------------- messages et vues

let minuterieAvis = null;
function avis(texte, erreur = false) {
  const zone = $('#avis');
  clearTimeout(minuterieAvis);
  $('span', zone).textContent = insecables(texte);
  $('use', zone).setAttribute('href', `img/icones.svg#${erreur ? 'attention' : 'coche'}`);
  zone.classList.toggle('erreur', erreur);
  zone.hidden = !texte;
  // Le temps de lire : une longue phrase reste plus longtemps. Une erreur attend qu'on la ferme.
  if (texte && !erreur) minuterieAvis = setTimeout(() => { zone.hidden = true; }, Math.max(4000, texte.length * 70));
}
$('#avis button').addEventListener('click', () => avis(''));

function expliquer(e) {
  if (e instanceof Refus) return e.message;
  if (e instanceof api.ErreurApi) {
    if (e.message === 'reseau') return 'Impossible de joindre le serveur. Vérifiez la connexion.';
    return `Le serveur a refusé\u00A0: ${e.message}`;
  }
  return `Quelque chose n’a pas fonctionné\u00A0: ${e.message}`;
}

/** Exécute une action en montrant les erreurs au lieu de les perdre. */
async function essayer(action) {
  try {
    avis('');
    await action();
  } catch (e) {
    console.warn(e);
    if (e.message === 'session_expiree') afficherConnexion('Votre session a expiré.');
    else avis(expliquer(e), true);
  }
}

function vue(nom) {
  document.body.dataset.vue = nom;
  for (const id of ['connexion', 'liste', 'evenement']) $(`#vue-${id}`).hidden = id !== nom;
  $('#deconnexion').hidden = nom === 'connexion';
  window.scrollTo(0, 0);
}

function afficherConnexion(message = '') {
  api.oublierSession();
  $('#connexion-message').textContent = message;
  vue('connexion');
}

// ---------------------------------------------------------------- connexion

async function entrer() {
  const lignes = await api.lire('administrateurs', 'select=user_id');
  if (!lignes.length) {
    afficherConnexion('Ce compte n’est pas administrateur (voir le guide d’installation).');
    return;
  }
  await afficherListe();
}

$('#vue-connexion').addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = $('#connexion-message');
  message.textContent = '';
  try {
    await api.connecter($('#email').value.trim(), $('#motdepasse').value);
    $('#motdepasse').value = '';
    await entrer();
  } catch (erreur) {
    // Supabase répond 400 dans les deux cas : le mot de passe peut être juste et le compte pas encore confirmé.
    if (erreur.corps?.error_code === 'email_not_confirmed') message.textContent = 'Ce compte n’est pas confirmé (voir le dépannage du guide d’installation).';
    else message.textContent = erreur.statut === 400 ? 'Adresse ou mot de passe incorrect.' : expliquer(erreur);
  }
});
$('#deconnexion').addEventListener('click', () => afficherConnexion());

// ---------------------------------------------------------------- liste

const aujourdhui = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-JJ local

function dateLimite(e) {
  const depart = new Date(`${(e.date_evenement || e.cree_le).slice(0, 10)}T12:00:00`);
  depart.setDate(depart.getDate() + completer(e.reglages).jours_conservation);
  return depart.toLocaleDateString('sv-SE');
}

const mega = (octets) => `${(octets / 1048576).toLocaleString('fr-BE', { maximumFractionDigits: 1 })} Mo`;

/** Où en est l'événement : le mot et le ton de sa pastille. */
function situation(e) {
  if (e.clos) return ['Clos', ''];
  if (!e.date_evenement) return ['Ouvert', 'bleu'];
  const jour = e.date_evenement.slice(0, 10);
  if (jour === aujourdhui()) return ['Aujourd’hui', 'vert'];
  return jour > aujourdhui() ? ['À venir', 'bleu'] : ['Passé', ''];
}
const badge = ([texte, ton]) => el('span', { classe: 'badge', 'data-ton': ton || null, texte });

function blocDate(iso) {
  if (!iso) return el('span', { classe: 'date' }, icone('calendrier'), 'Sans date');
  const jour = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return el('span', { classe: 'date' }, el('b', { texte: jour.getDate() }), ` ${jour.toLocaleDateString('fr-BE', { month: 'short', year: 'numeric' })}`);
}

function ligneEvenement(e, nombre) {
  const r = completer(e.reglages);
  const limite = dateLimite(e);
  const depassee = nombre > 0 && limite < aujourdhui();
  return el('li', {}, el('button', { type: 'button', onclick: () => essayer(() => ouvrir(e.id)) },
    blocDate(e.date_evenement),
    el('span', { classe: 'nom-evenement' },
      el('strong', { texte: e.nom }),
      el('small', { texte: [PROFILS[r.profil].nom, r.lieu].filter(Boolean).join(', ') })),
    badge(situation(e)),
    // « lu » : dit aux lecteurs d'écran, et montré quand le tableau perd ses titres de colonnes.
    el('span', {}, String(nombre), el('span', { classe: 'lu', texte: nombre > 1 ? ' photos' : ' photo' })),
    el('span', { classe: depassee ? 'alerte' : 'aide' },
      nombre > 0 && el('span', { classe: 'lu', texte: 'Effacement prévu le ' }),
      nombre > 0 ? `${dateFrancaise(limite)}${depassee ? ', dépassé' : ''}` : 'Rien à effacer'),
  ));
}

async function afficherListe() {
  evenement = null;
  vue('liste');
  const [evenements, toutes] = await Promise.all([
    api.lireTout('evenements', 'select=*&order=cree_le.desc'),
    api.lireTout('captures', 'select=evenement_id,statut,taille&order=id'),
  ]);
  const total = toutes.reduce((somme, c) => somme + Number(c.taille || 0), 0);
  $('#stockage').textContent = `${mega(total)} utilisés sur ${STOCKAGE.toLocaleString('fr-BE')} Mo (offre gratuite de Supabase)`;
  $('#jauge').style.width = `${Math.min(100, (total / 1048576 / STOCKAGE) * 100)}%`;
  $('#jauge').hidden = !total;

  const nombreDe = (e) => toutes.filter((c) => c.evenement_id === e.id && c.statut === 'recue').length;
  $('.colonnes-liste').hidden = !evenements.length;
  $('#liste').replaceChildren(...evenements.map((e) => ligneEvenement(e, nombreDe(e))));
  if (!evenements.length) $('#liste').append(el('li', { classe: 'vide' }, icone('calendrier'), 'Aucun événement pour l’instant. Créez le premier ci-dessus.'));
}

/** Code à six chiffres, différent pour chaque événement. */
const codeAuHasard = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');

$('#nv-profil').replaceChildren(...Object.entries(PROFILS).map(([v, p]) => el('option', { value: v, texte: p.nom })));
$('#nouveau').addEventListener('submit', (e) => {
  e.preventDefault();
  essayer(async () => {
    const cree = await api.inserer('evenements', {
      nom: $('#nv-nom').value.trim(),
      date_evenement: $('#nv-date').value || null,
      reglages: { ...reglagesDuProfil($('#nv-profil').value), code_reglages: codeAuHasard() },
    });
    $('#nouveau').reset();
    await ouvrir(cree.id);
    avis('Événement créé. Vérifiez les réglages.');
  });
});

// ---------------------------------------------------------------- un événement

async function ouvrir(id) {
  const [recu] = await api.lire('evenements', `select=*&id=eq.${id}`);
  if (!recu) { await afficherListe(); return; }
  evenement = { ...recu, reglages: completer(recu.reglages) };
  captures = [];
  attendues = 0;
  vues = '';
  cadreMontre = '';
  telechargees = new Set();
  $('#avancement').textContent = '';
  $('#sans-zip').checked = false;
  $('#confirmation').value = '';
  activerEffacement();
  montrerEntete();
  vue('evenement');
  remplirFormulaire();
  montrerOnglet('reglages');
  // Pour le compteur de l'onglet « Photos » : une panne ici n'empêche pas de régler l'événement.
  chargerPhotos().catch((e) => console.warn('Lecture des photos', e.message));
}

/** Titre et faits, tels qu'ils sont enregistrés. */
function montrerEntete() {
  const r = evenement.reglages;
  $('#ev-titre').textContent = evenement.nom;
  $('#ev-faits').replaceChildren(badge(situation(evenement)), ...[
    ['calendrier', dateFrancaise(evenement.date_evenement) || 'Sans date'], ['horloge', r.horaire], ['lieu', r.lieu],
  ].filter(([, texte]) => texte).map(([nom, texte]) => el('span', {}, icone(nom), texte)));
  for (const nom of ['borne', 'diaporama']) $(`#ouvrir-${nom}`).href = adresseDe(nom);
}

function montrerOnglet(nom) {
  for (const o of ['reglages', 'codes', 'photos', 'fin']) $(`#onglet-${o}`).hidden = o !== nom;
  $$('.onglets button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.onglet === nom)));
  if (nom === 'codes') remplirCodes();
  if (nom === 'photos' || nom === 'fin') essayer(() => chargerPhotos());
}
$$('.onglets button').forEach((b) => b.addEventListener('click', () => montrerOnglet(b.dataset.onglet)));
$('#retour-liste').addEventListener('click', () => essayer(afficherListe));

// ---------------------------------------------------------------- réglages

const optionsDe = (objet, texte = (v) => v) => Object.entries(objet).map(([v, t]) => el('option', { value: v, texte: texte(t) }));
champ('profil').append(...optionsDe(PROFILS, (p) => p.nom));
champ('logo_mode').append(...optionsDe(MODES_LOGO));

/** Une tuile à cocher : l'image de ce qu'on choisit, puis son nom. */
const tuiles = (objet, type, name, dessin, signe = () => null) => Object.entries(objet).map(([value, nom]) =>
  el('label', { classe: 'tuile' }, dessin(value), el('span', { classe: 'nom' }, el('input', { type, name, value }), signe(value), nom)));
/** L'accueil de la borne en miniature, aux couleurs du thème. */
const miniature = (theme) => el('span', { classe: 'miniature', 'data-theme': theme, 'aria-hidden': 'true' },
  el('span', {}, el('img', { src: LOGOS[theme], alt: '' }), el('i')),
  el('span', { classe: 'photo' }, el('i')));
$('#themes').replaceChildren(...tuiles(THEMES, 'radio', 'theme', miniature));
$('#styles').replaceChildren(...tuiles(CADRES, 'checkbox', 'styles', () => el('span', { classe: 'tuile-image' }, el('canvas', { width: '400', height: '300' }))));
$('#formats').replaceChildren(...tuiles(FORMATS, 'checkbox', 'formats', () => null, (v) => icone(v === 'bande' ? 'grille' : 'photo')));

const CASES = ['qr', 'airdrop', 'anglais', 'diaporama', 'accord_adulte', 'validation'];
const SIMPLES = ['sous_titre', 'horaire', 'lieu', 'profil', 'theme', 'logo_mode', 'jours_conservation', 'contact', 'texte_info', 'decompte', 'retour_accueil', 'code_reglages'];
const coches = (nom) => $$(`input[name="${nom}"]:checked`, formulaire).map((c) => c.value);

function poser(reglages) {
  for (const nom of SIMPLES) champ(nom).value = reglages[nom];
  for (const nom of CASES) champ(nom).checked = reglages[nom];
  for (const nom of ['formats', 'styles']) {
    $$(`input[name="${nom}"]`, formulaire).forEach((c) => { c.checked = reglages[nom].includes(c.value); });
  }
}

function saisis() {
  const r = { ...evenement.reglages };
  for (const nom of SIMPLES) r[nom] = champ(nom).value.trim();
  for (const nom of CASES) r[nom] = champ(nom).checked;
  r.formats = coches('formats');
  r.styles = coches('styles');
  // Vidé par mégarde, le code laisserait les réglages ouverts à tous.
  r.code_reglages ||= evenement.reglages.code_reglages || codeAuHasard();
  return completer(r);
}

function remplirFormulaire() {
  champ('nom').value = evenement.nom;
  champ('date_evenement').value = evenement.date_evenement || '';
  poser(evenement.reglages);
  direEtat('');
  afficherLogo();
  afficherModeles();
  afficherPartenaires();
  dessinerApercus();
}

function direEtat(texte, ton = 'bleu') {
  $('#etat-enregistrement').textContent = texte;
  $('#etat-enregistrement').dataset.ton = ton;
}

let attenteApercu = null;
formulaire.addEventListener('input', (e) => {
  if (e.target.name === 'format-apercu') { montrerApercus(); return; }
  // Les fichiers importés s'enregistrent aussitôt, à part.
  if (e.target.type === 'file' || e.target.closest('#logo-importe, #modeles, #liste-partenaires')) return;
  if (e.target.name === 'styles' && e.target.checked) cadreMontre = e.target.value; // en grand dès qu'on le coche
  direEtat('Modifications pas encore enregistrées.');
  clearTimeout(attenteApercu);
  attenteApercu = setTimeout(dessinerApercus, 250);
});

$('#appliquer-profil').addEventListener('click', () => {
  poser(completer({ ...saisis(), ...PROFILS[champ('profil').value].valeurs }));
  direEtat('Réglages du type appliqués, pas encore enregistrés.');
  dessinerApercus();
});

formulaire.addEventListener('submit', (e) => {
  e.preventDefault();
  essayer(async () => {
    if (!coches('formats').length) {
      avis('Cochez au moins un format.', true);
      return;
    }
    const nombre = coches('styles').length + evenement.reglages.modeles.length;
    if (!nombre || nombre > MAX_CADRES) {
      avis(nombre ? `Six cadres au maximum : vous en avez ${nombre}.` : 'Cochez un cadre fourni ou importez un modèle.', true);
      return;
    }
    const champs = { nom: champ('nom').value.trim(), date_evenement: champ('date_evenement').value || null, reglages: saisis() };
    await api.modifier('evenements', `id=eq.${evenement.id}`, champs);
    Object.assign(evenement, champs);
    champ('code_reglages').value = champs.reglages.code_reglages;
    montrerEntete();
    direEtat('Enregistré. Les bornes suivent en moins d’une minute, depuis leur accueil.', 'vert');
  });
});

// ---------------------------------------------------------------- aperçu des cadres

const imagesEnCache = new Map();
function image(url) {
  if (!imagesEnCache.has(url)) {
    imagesEnCache.set(url, (async () => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.src = url;
      await i.decode();
      return i;
    })().catch(() => null));
  }
  return imagesEnCache.get(url);
}

const atelier = document.createElement('canvas'); // sert à tous les montages : une seule grande image en mémoire

/** Copie un montage dans une toile plus petite. */
function reduire(toile, largeur, vers = document.createElement('canvas')) {
  vers.width = largeur;
  vers.height = largeur * 0.75;
  const g = vers.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(toile, 0, 0, vers.width, vers.height);
  return vers;
}

let apercu = null; // de quoi dessiner : { cadres, formats, commun, personnages }
let cadreMontre = ''; // clé du cadre montré en grand
const formatMontre = () => (apercu.formats.length > 1 ? $('[name="format-apercu"]:checked').value : apercu.formats[0]);
const monter = ({ cadre, modele = null }, format) =>
  composer(format, format === 'bande' ? apercu.personnages : apercu.personnages.slice(0, 1), { ...apercu.commun, cadre, modele }, atelier);

/** Les cadres que l'invité pourra choisir : le premier, ou celui qu'on touche, est montré en grand. */
function montrerApercus() {
  $('#format-apercu').hidden = apercu.formats.length < 2;
  $('#apercus').replaceChildren(...apercu.cadres.map((c) => el('figure', {},
    el('button', { type: 'button', onclick: () => montrerEnGrand(c.cle) }, reduire(monter(c, formatMontre()), 240), el('span', { texte: c.nom })))));
  montrerEnGrand(cadreMontre);
}

function montrerEnGrand(cle) {
  const rang = Math.max(0, apercu.cadres.findIndex((c) => c.cle === cle));
  const montre = apercu.cadres[rang];
  if (!montre) return;
  cadreMontre = montre.cle;
  $$('#apercus button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === rang)));
  const toile = $('#grand-apercu canvas');
  toile.setAttribute('aria-label', `${montre.nom}, ${FORMATS[formatMontre()].toLowerCase()}`);
  reduire(monter(montre, formatMontre()), 960, toile);
}

let dernierDessin = 0;
async function dessinerApercus() {
  const numero = ++dernierDessin;
  const r = saisis();
  $('#texte-auto').textContent = texteInformation({ ...r, texte_info: '' }, champ('date_evenement').value);
  // Une durée hors limites ne s'enregistre pas : dire laquelle est attendue plutôt qu'annoncer autre chose.
  const fausse = ['decompte', 'retour_accueil'].map(champ).find((c) => !c.value || !c.validity.valid);
  $('#texte-borne').textContent = insecables(fausse
    ? `${fausse.name === 'decompte' ? 'Compte à rebours' : 'Retour à l’accueil'} : indiquez un nombre entre ${fausse.min} et ${fausse.max} secondes.`
    : texteBorne(r));
  const temoin = $('#temoin');
  temoin.dataset.theme = r.theme;
  $('#grand-apercu').dataset.theme = r.theme;
  const logoImporte = r.logo_mode === 'importe' ? r.logo : null;
  montrerFondDuLogo(getComputedStyle(temoin).getPropertyValue('--fond').trim());
  const adresseLogo = logoImporte ? api.urlPublique('cadres', r.logo.chemin) : r.logo_mode === 'theme' ? LOGOS_CADRE[r.theme] : '';
  const [logo, logoClair, ...images] = await Promise.all([
    adresseLogo ? image(adresseLogo) : null,
    adresseLogo && !logoImporte && LOGOS_CLAIRS[r.theme] ? image(LOGOS_CLAIRS[r.theme]) : null,
    ...r.modeles.map((m) => image(api.urlPublique('cadres', m.chemin))),
  ]);
  if (numero !== dernierDessin) return;
  const commun = {
    titre: champ('nom').value,
    sousTitre: r.sous_titre,
    date: dateFrancaise(champ('date_evenement').value),
    couleurs: couleursDe(temoin),
    logo,
    logoClair,
    logoImporte,
  };
  const modeles = r.modeles.map((m, i) => ({ cle: m.chemin, nom: m.nom, modele: images[i] && { type: m.type, image: images[i], texte: m.texte } }));
  const fournis = Object.entries(CADRES).map(([cle, nom]) => ({ cle, nom, cadre: cle }));
  apercu = {
    commun,
    personnages: silhouettes(commun.couleurs),
    formats: r.formats,
    cadres: [...modeles.filter((m) => m.modele), ...fournis.filter((f) => r.styles.includes(f.cle))],
  };
  // Une vignette par cadre, coché ou non : on choisit en voyant.
  const vignettes = [...$$('#styles canvas'), ...$$('#modeles canvas')];
  [...fournis, ...modeles].forEach((c, i) => { if (c.cadre || c.modele) reduire(monter(c, 'photo'), 400, vignettes[i]); });
  montrerApercus();
}

// ---------------------------------------------------------------- modèles importés

function afficherModeles() {
  const { modeles } = evenement.reglages;
  $('#modeles').replaceChildren(...modeles.map((m, i) => {
    const changer = (champs) => essayer(() => enregistrerModeles(modeles.map((x, j) => (j === i ? { ...x, ...champs } : x))));
    const retirer = el('button', { type: 'button', classe: 'danger', texte: 'Retirer' });
    confirmerDeuxFois(retirer, () => essayer(async () => {
      await enregistrerModeles(modeles.filter((_, j) => j !== i));
      await api.retirer('cadres', [m.chemin]);
    }), 'Confirmer');
    return el('li', {},
      el('canvas', { width: '400', height: '300' }),
      el('div', { classe: 'champs' },
        el('label', { classe: 'champ' }, 'Nom', el('input', { value: m.nom, maxlength: '40', onchange: (e) => changer({ nom: e.target.value.trim() || m.nom }) })),
        el('label', { classe: 'champ' }, 'Placement', el('select', { onchange: (e) => changer({ type: e.target.value }) },
          ...Object.entries(TYPES_MODELE).map(([v, t]) => el('option', { value: v, texte: t, selected: v === m.type })))),
        el('label', { classe: 'case' }, el('input', { type: 'checkbox', checked: m.texte, onchange: (e) => changer({ texte: e.target.checked }) }), 'Ajouter le texte et le logo')),
      retirer);
  }));
}

async function enregistrerModeles(modeles) {
  const reglages = { ...evenement.reglages, modeles };
  await api.modifier('evenements', `id=eq.${evenement.id}`, { reglages });
  evenement.reglages = reglages;
  afficherModeles();
  await dessinerApercus();
}

/** « fete_gala_fond.png » devient « Fete gala » : c'est le nom que lira l'invité. */
function nomLisible(fichier) {
  const nom = fichier.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/ (devant|fond)$/i, '').trim().slice(0, 40);
  return nom.charAt(0).toUpperCase() + nom.slice(1);
}

/** Une grande partie transparente : le modèle se place devant les photos. */
function estTransparent(imageSource) {
  const toile = document.createElement('canvas');
  toile.width = 160;
  toile.height = 120;
  const g = toile.getContext('2d');
  g.drawImage(imageSource, 0, 0, 160, 120);
  const { data } = g.getImageData(0, 0, 160, 120);
  let vides = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) vides++;
  return vides > 160 * 120 * 0.1;
}

$('#fichier-modele').addEventListener('change', (e) => essayer(async () => {
  const fichiers = [...e.target.files];
  e.target.value = '';
  const remarques = [];
  for (const fichier of fichiers) {
    if (!['image/png', 'image/jpeg'].includes(fichier.type)) { avis(`${fichier.name} : un modèle doit être un PNG ou un JPG.`, true); return; }
    if (fichier.size > 5 * 1048576) { avis(`${fichier.name} dépasse 5 Mo : réduisez-le.`, true); return; }
    if (evenement.reglages.modeles.length + coches('styles').length >= MAX_CADRES) {
      avis('Six cadres au maximum : décochez un cadre fourni ou retirez un modèle.', true);
      return;
    }
    const mesure = await createImageBitmap(fichier);
    const type = estTransparent(mesure) ? 'dessus' : 'fond';
    const chemin = `${evenement.id}/modele_${Date.now()}.${fichier.type === 'image/png' ? 'png' : 'jpg'}`;
    await api.deposer('cadres', chemin, fichier);
    const nom = nomLisible(fichier);
    cadreMontre = chemin; // l'aperçu montre aussitôt ce qu'on vient d'importer
    await enregistrerModeles([...evenement.reglages.modeles, { nom, type, chemin, texte: true }]);
    if (Math.abs(mesure.width / mesure.height - 4 / 3) > 0.01) remarques.push(`${nom} (${mesure.width} × ${mesure.height}) sera recadré au format 4 sur 3`);
    else if (mesure.width < 1600) remarques.push(`${nom} est petit (${mesure.width} × ${mesure.height}), il paraîtra moins net`);
  }
  avis(remarques.length ? `Importé. Attention : ${remarques.join(' ; ')}.` : 'Modèle importé. Vérifiez son placement et l’aperçu ; s’il contient déjà son texte, décochez « Ajouter le texte et le logo ».', Boolean(remarques.length));
}));

// ---------------------------------------------------------------- logo de l'événement

/**
 * Vérifie un logo et le rend prêt à déposer : fond blanc et marges vides retirés.
 * Un SVG devient un PNG : le stockage n'accepte que des images simples.
 */
async function preparerLogo(fichier) {
  if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(fichier.type)) throw new Refus(`${fichier.name} : un logo doit être un PNG, un JPG ou un SVG.`);
  if (fichier.size > 5 * 1048576) throw new Refus(`${fichier.name} dépasse 5 Mo : réduisez-le.`);
  const url = URL.createObjectURL(fichier);
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    const vectoriel = fichier.type === 'image/svg+xml';
    const plafond = Math.min(1600 / source.naturalWidth, 800 / source.naturalHeight);
    const k = vectoriel ? plafond : Math.min(1, plafond);
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.round(source.naturalWidth * k));
    toile.height = Math.max(1, Math.round(source.naturalHeight * k));
    const g = toile.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, 0, 0, toile.width, toile.height);
    const pixels = g.getImageData(0, 0, toile.width, toile.height);
    const detoure = retirerFondBlanc(pixels.data, toile.width, toile.height);
    const z = cadrer(pixels.data, toile.width, toile.height);
    const { clair, sombre } = analyser(pixels.data);
    // Dessiné pour du blanc, un logo détouré garde sa plaque sur un thème sombre.
    const constat = { clair, detoure, sombre: sombre || detoure };
    const rogne = z.l < toile.width || z.h < toile.height;
    if (!vectoriel && !detoure && !rogne) return { blob: fichier, extension: fichier.type === 'image/png' ? 'png' : 'jpg', ...constat };
    toile.width = z.l;
    toile.height = z.h;
    g.putImageData(pixels, -z.x, -z.y);
    const blob = await new Promise((r) => toile.toBlob(r, 'image/png'));
    if (!blob) throw new Error('conversion impossible');
    return { blob, extension: 'png', ...constat };
  } catch (e) {
    console.warn(e);
    throw new Refus(`${fichier.name} est illisible. Enregistrez ce logo en PNG, puis réessayez.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** La vignette montre le logo comme à l'accueil : sur la couleur du thème, avec ou sans plaque blanche. */
function montrerFondDuLogo(couleur) {
  const vignette = $('#logo-importe img');
  if (vignette) vignette.style.background = plaqueBlanche(evenement.reglages.logo, couleur) ? '#fff' : couleur;
}

function afficherLogo() {
  const { logo } = evenement.reglages;
  // Sans fichier, ce choix n'aurait rien à montrer.
  champ('logo_mode').querySelector('[value="importe"]').disabled = !logo;
  if (!logo) { $('#logo-importe').replaceChildren(); return; }
  const retirer = el('button', { type: 'button', classe: 'danger', texte: 'Retirer' });
  confirmerDeuxFois(retirer, () => essayer(async () => {
    await enregistrerLogo(null);
    await api.retirer('cadres', [logo.chemin]);
  }), 'Confirmer');
  $('#logo-importe').replaceChildren(el('li', {},
    el('img', { src: api.urlPublique('cadres', logo.chemin), alt: '' }),
    el('div', { classe: 'champs' },
      el('label', { classe: 'champ' }, 'Nom (pour les lecteurs d’écran)', el('input', { value: logo.nom, maxlength: '40', onchange: (e) => essayer(() =>
        enregistrerLogo({ ...logo, nom: e.target.value.trim() || logo.nom }, champ('logo_mode').value)) })),
      el('label', { classe: 'champ' }, 'Fond du logo', el('select', { onchange: (e) => essayer(() => enregistrerLogo({ ...logo, fond: e.target.value }, champ('logo_mode').value)) },
        ...Object.entries(FONDS_LOGO).map(([v, t]) => el('option', { value: v, texte: t, selected: v === logo.fond }))))),
    retirer));
}

/** Le logo et son choix s'enregistrent aussitôt ; le reste du formulaire attend « Enregistrer ». */
async function enregistrerLogo(logo, mode = logo ? 'importe' : 'theme') {
  const reglages = { ...evenement.reglages, logo, logo_mode: mode };
  await api.modifier('evenements', `id=eq.${evenement.id}`, { reglages });
  evenement.reglages = reglages;
  champ('logo_mode').value = mode;
  afficherLogo();
  await dessinerApercus();
}

$('#fichier-logo').addEventListener('change', (e) => essayer(async () => {
  const [fichier] = e.target.files;
  e.target.value = '';
  if (!fichier) return;
  const { blob, extension, clair, detoure, sombre } = await preparerLogo(fichier);
  const ancien = evenement.reglages.logo;
  const chemin = `${evenement.id}/logo_${Date.now()}.${extension}`;
  await api.deposer('cadres', chemin, blob);
  await enregistrerLogo({ nom: nomLisible(fichier), chemin, fond: 'auto', sombre });
  if (ancien) await api.retirer('cadres', [ancien.chemin]);
  avis(clair
    ? 'Logo importé, mais il est très clair : il se verra mal sur les photos et les thèmes clairs. Préférez la version foncée ou en couleur.'
    : `Logo de l’événement importé${detoure ? ', son fond blanc est retiré' : ''}. Vérifiez l’aperçu.`, clair);
}));

// ---------------------------------------------------------------- logos des partenaires

function afficherPartenaires() {
  const { partenaires } = evenement.reglages;
  $('#liste-partenaires').replaceChildren(...partenaires.map((p, i) => {
    const retirer = el('button', { type: 'button', classe: 'danger', texte: 'Retirer' });
    confirmerDeuxFois(retirer, () => essayer(async () => {
      await enregistrerPartenaires(partenaires.filter((_, j) => j !== i));
      await api.retirer('cadres', [p.chemin]);
    }), 'Confirmer');
    return el('li', {},
      el('img', { src: api.urlPublique('cadres', p.chemin), alt: '' }),
      el('label', { classe: 'champ' }, 'Nom', el('input', { value: p.nom, maxlength: '40', onchange: (e) => essayer(() =>
        enregistrerPartenaires(partenaires.map((x, j) => (j === i ? { ...x, nom: e.target.value.trim() || x.nom } : x)))) })),
      retirer);
  }));
}

async function enregistrerPartenaires(partenaires) {
  const reglages = { ...evenement.reglages, partenaires };
  await api.modifier('evenements', `id=eq.${evenement.id}`, { reglages });
  evenement.reglages = reglages;
  afficherPartenaires();
}

$('#fichier-partenaire').addEventListener('change', (e) => essayer(async () => {
  const fichiers = [...e.target.files];
  e.target.value = '';
  for (const fichier of fichiers) {
    if (evenement.reglages.partenaires.length >= MAX_PARTENAIRES) throw new Refus('Quatre logos au maximum : retirez-en un.');
    const { blob, extension } = await preparerLogo(fichier);
    const chemin = `${evenement.id}/partenaire_${Date.now()}.${extension}`;
    await api.deposer('cadres', chemin, blob);
    const nom = nomLisible(fichier);
    await enregistrerPartenaires([...evenement.reglages.partenaires, { nom, chemin }]);
  }
  avis('Logo ajouté à l’accueil de la borne.');
}));

// Gabarit : où se placent les photos, quel que soit le modèle.
$('#gabarit').addEventListener('click', () => essayer(async () => {
  const [L, H] = TAILLES.photo;
  const z = ZONE_MODELE;
  const toile = document.createElement('canvas');
  toile.width = L;
  toile.height = H;
  const g = toile.getContext('2d');
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, L, H);
  g.fillStyle = '#C9D3DF';
  g.fillRect(z.x, z.y, z.w, z.h);
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = z.ecart;
  g.beginPath();
  g.moveTo(z.x + z.w / 2, z.y);
  g.lineTo(z.x + z.w / 2, z.y + z.h);
  g.moveTo(z.x, z.y + z.h / 2);
  g.lineTo(z.x + z.w, z.y + z.h / 2);
  g.stroke();
  g.fillStyle = '#2B3A5C';
  g.textAlign = 'center';
  g.font = '600 38px system-ui, sans-serif';
  g.fillText(`Zone des photos : ${z.w} × ${z.h}, à ${z.x} px du haut et des côtés`, L / 2, z.y + z.h / 4);
  g.fillText('Photo : toute la zone. 4 poses : la zone coupée en quatre.', L / 2, z.y + (3 * z.h) / 4);
  g.fillText(`Bande du bas (${H - z.y - z.h} px) : le texte ajouté, ou le vôtre`, L / 2, z.y + z.h + (H - z.y - z.h) / 2);
  g.font = '400 30px system-ui, sans-serif';
  g.fillText('Modèle « devant » : la zone grise doit être transparente.', L / 2, H - 40);
  const blob = await new Promise((r) => toile.toBlob(r, 'image/png'));
  telecharger(blob, 'gabarit_photobooth_1600x1200.png');
}));

// ---------------------------------------------------------------- codes et liens

const PAGES = { borne: 'index.html', diaporama: 'diaporama.html' };
const adresseDe = (nom) => adresseDuSite(`${PAGES[nom]}?code=${evenement[`code_${nom}`]}`);

function remplirCodes() {
  for (const nom of Object.keys(PAGES)) {
    const url = adresseDe(nom);
    $(`#code-${nom}`).textContent = evenement[`code_${nom}`];
    $(`#lien-${nom}`).textContent = url;
    $(`#lien-${nom}`).href = url;
  }
  dessinerQR($('#qr-borne'), $('#lien-borne').href);
}

const nouveauCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((o) => o.toString(16).padStart(2, '0')).join('').toUpperCase();

for (const nom of ['borne', 'diaporama']) {
  confirmerDeuxFois($(`#renouveler-${nom}`), () => essayer(async () => {
    const code = nouveauCode();
    await api.modifier('evenements', `id=eq.${evenement.id}`, { [`code_${nom}`]: code });
    evenement[`code_${nom}`] = code;
    remplirCodes();
    montrerEntete();
    avis('Nouveau code enregistré.');
  }), 'Confirmer le changement');
}

async function copier(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    avis('Lien copié.');
  } catch {
    avis(`Copie impossible. Le lien : ${texte}`, true);
  }
}
$$('[data-copier]').forEach((b) => b.addEventListener('click', () => copier($(`#${b.dataset.copier}`).href)));

// ---------------------------------------------------------------- photos

let vues = ''; // dernière liste affichée, pour ne pas redessiner sans raison

/** `discret` : relecture automatique, qui ne touche à l'écran que si la liste a changé. */
async function chargerPhotos({ discret = false } = {}) {
  const { id } = evenement;
  const toutes = await api.lireTout('captures', `select=*&evenement_id=eq.${id}&order=prise_le.desc,id`);
  if (evenement?.id !== id) return;
  const empreinte = JSON.stringify(toutes);
  if (discret && empreinte === vues) return;
  vues = empreinte;
  captures = toutes.filter((c) => c.statut === 'recue');
  attendues = toutes.length - captures.length;
  if (!discret) montrees = PAR_PAGE;
  afficherPhotos();
  afficherFin();
}

// Pendant l'événement, les photos à valider arrivent toutes seules : dans leur onglet toutes les 10 secondes,
// ailleurs une fois par minute, pour le compteur.
let tours = 0;
setInterval(() => {
  if (!evenement || $('#vue-evenement').hidden || document.hidden) return;
  if ($('#onglet-photos').hidden && ++tours % 6) return;
  chargerPhotos({ discret: true }).catch((e) => console.warn('Relecture des photos', e.message));
}, 10000);

const surEcran = (c) => c.publier && !c.masquee && (c.validee || !evenement.reglages.validation);
const aValider = (c) => evenement.reglages.validation && c.publier && !c.masquee && !c.validee;
const FILTRES = { toutes: () => true, valider: aValider, ecran: surEcran, masquees: (c) => c.masquee };

const RIEN = {
  toutes: 'Aucune photo pour l’instant. Celles que les invités gardent arrivent ici toutes seules.',
  valider: 'Aucune photo à valider.',
  ecran: 'Aucune photo sur le grand écran.',
  masquees: 'Aucune photo masquée.',
};

function afficherPhotos() {
  const nombres = Object.fromEntries(Object.entries(FILTRES).map(([nom, garde]) => [nom, captures.filter(garde).length]));
  $$('[name="filtre"]').forEach((b) => { $('.compte', b.parentElement).textContent = nombres[b.value]; });
  const compteur = $('#compte-photos');
  compteur.toggleAttribute('data-a-valider', nombres.valider > 0);
  compteur.textContent = nombres.valider ? `${nombres.valider} à valider` : nombres.toutes || '';
  $('#resume-photos').textContent = attendues ? accorder(attendues, 'photo(s) annoncée(s) par une borne, pas encore arrivée(s).') : '';
  const filtre = $('[name="filtre"]:checked').value;
  const liste = captures.filter(FILTRES[filtre]);
  $('#grille').replaceChildren(...liste.slice(0, montrees).map(vignette));
  if (!liste.length) $('#grille').append(el('p', { classe: 'vide' }, icone('photo'), RIEN[filtre]));
  $('#plus-photos').hidden = liste.length <= montrees;
}

function vignette(c) {
  const quand = new Date(c.prise_le).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const detail = [FORMATS[c.format], c.borne].filter(Boolean).join(', ');
  const adresse = api.urlPublique('photos', c.fichier);
  const iconeSeule = (nom, texte, onclick) => el('button', { type: 'button', classe: 'discret', 'aria-label': texte, title: texte, onclick }, icone(nom));
  const supprimer = iconeSeule('corbeille', 'Supprimer cette photo');
  confirmerDeuxFois(supprimer, () => essayer(async () => {
    await api.retirer('photos', [c.fichier]);
    await api.supprimer('captures', `id=eq.${c.id}`);
    captures = captures.filter((x) => x.id !== c.id);
    afficherPhotos();
  }), 'Supprimer');

  const changer = (champs) => () => essayer(async () => {
    await api.modifier('captures', `id=eq.${c.id}`, champs);
    Object.assign(c, champs);
    afficherPhotos();
  });
  const etat = c.masquee ? ['Masquée', ''] : aValider(c) ? ['À valider', 'rouge'] : surEcran(c) ? ['Grand écran', 'vert'] : null;

  return el('figure', { classe: 'vignette', 'data-id': c.id },
    el('button', { type: 'button', classe: 'agrandir', onclick: () => montrerPhoto(adresse, quand, detail) },
      el('img', { src: adresse, loading: 'lazy', alt: `Agrandir la photo du ${quand}` })),
    etat && badge(etat),
    el('figcaption', {},
      el('span', {}, el('b', { texte: quand }), detail),
      iconeSeule('copier', 'Copier le lien de cette photo', () => copier(adresseDuSite(`photo.html?id=${c.id}`))),
      supprimer),
    c.publier && el('div', { classe: 'actions' },
      aValider(c) && el('button', { type: 'button', classe: 'principal', texte: 'Valider', onclick: changer({ validee: true }) }),
      el('button', { type: 'button', texte: c.masquee ? 'Réafficher' : aValider(c) ? 'Refuser' : 'Masquer', onclick: changer({ masquee: !c.masquee }) })),
  );
}

function montrerPhoto(adresse, quand, detail) {
  const fenetre = $('#agrandie');
  $('img', fenetre).src = adresse;
  $('img', fenetre).alt = `Photo du ${quand}`;
  $('p', fenetre).textContent = `${quand}, ${detail.toLowerCase()}`;
  fenetre.showModal();
}
$('#agrandie').addEventListener('close', () => $('#agrandie img').removeAttribute('src'));

$('#filtre').addEventListener('change', () => { montrees = PAR_PAGE; afficherPhotos(); });
$('#plus-photos').addEventListener('click', () => { montrees += PAR_PAGE; afficherPhotos(); });
$('#relire-photos').addEventListener('click', () => essayer(() => chargerPhotos()));

// ---------------------------------------------------------------- après l'événement

function afficherFin() {
  const total = captures.reduce((somme, c) => somme + Number(c.taille || 0), 0);
  $('#resume-fin').textContent = [
    `${accorder(captures.length, 'photo(s)')}, ${mega(total)}. Effacement prévu le ${dateFrancaise(dateLimite(evenement))}.`,
    attendues ? `Attention, pas encore arrivé\u00A0: ${accorder(attendues, 'photo(s) annoncée(s) par une borne.')}` : '',
  ].filter(Boolean).join(' ');
  $('#tout-telecharger').disabled = zipEnCours || !captures.length;
  $('#etape-clore').dataset.faite = evenement.clos;
  $('#etape-zip').dataset.faite = captures.length > 0 && captures.every((c) => telechargees.has(c.id));
  $('#etat-clos').textContent = evenement.clos
    ? 'L’événement est clos\u00A0: les bornes ne prennent plus de photo et n’envoient plus rien.'
    : 'L’événement est ouvert\u00A0: les bornes peuvent prendre et envoyer des photos.';
  $('#clore').hidden = evenement.clos;
  $('#rouvrir').hidden = !evenement.clos;
}

const changerClos = (clos) => essayer(async () => {
  await api.modifier('evenements', `id=eq.${evenement.id}`, { clos });
  evenement.clos = clos;
  montrerEntete();
  await chargerPhotos();
  avis(clos ? 'Événement clos. Les bornes le sauront en moins d’une minute.' : 'Événement rouvert.');
});
confirmerDeuxFois($('#clore'), () => changerClos(true), 'Confirmer la clôture');
$('#rouvrir').addEventListener('click', () => changerClos(false));

/** Le fichier d'une photo, en trois essais ; rien s'il est introuvable. */
async function recupererPhoto(c) {
  for (let essai = 1; essai <= 3; essai++) {
    try {
      const reponse = await fetch(api.urlPublique('photos', c.fichier), { signal: AbortSignal.timeout(60000) });
      if (reponse.ok) return await reponse.blob();
      if (reponse.status === 404) return null;
    } catch { /* coupure : on réessaie */ }
    await pause(1000 * essai);
  }
  return null;
}

$('#tout-telecharger').addEventListener('click', () => essayer(async () => {
  zipEnCours = true;
  $('#tout-telecharger').disabled = true;
  try {
    await chargerPhotos(); // une borne a pu envoyer des photos depuis l'ouverture de l'onglet
    const liste = [...captures];
    const { nom } = evenement;
    const fichiers = [];
    const prises = new Set();
    const manquantes = [];
    for (const [i, c] of liste.entries()) {
      $('#avancement').textContent = `Téléchargement ${i + 1} sur ${liste.length}…`;
      const blob = await recupererPhoto(c);
      const heure = new Date(c.prise_le).toLocaleString('sv-SE').replace(/[: ]/g, '-'); // heure de cet ordinateur
      const nomPhoto = `${heure}_${c.format}_${c.id.slice(0, 8)}.jpg`;
      if (!blob) { manquantes.push(nomPhoto); continue; }
      fichiers.push({ nom: nomPhoto, blob });
      prises.add(c.id);
    }
    if (!fichiers.length) throw new Refus('Aucune photo n’a pu être téléchargée. Vérifiez la connexion, puis réessayez.');
    const sansAccents = nom.normalize('NFD').replace(/\p{Diacritic}/gu, '');
    telecharger(await zip(fichiers), `photos_${sansAccents.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.zip`);
    telechargees = prises;
    $('#avancement').textContent = `${accorder(fichiers.length, 'photo(s)')} dans le fichier ZIP. Ouvrez-le pour vérifier avant d’effacer.${
      manquantes.length ? ` ${manquantes.length} introuvable(s)\u00A0: ${manquantes.join(', ')}.` : ''}`;
  } catch (e) {
    $('#avancement').textContent = '';
    throw e;
  } finally {
    zipEnCours = false;
    if (evenement) afficherFin();
  }
}));

function activerEffacement() {
  const ok = Boolean(evenement) && $('#confirmation').value.trim() === evenement.nom.trim();
  $('#effacer-photos').disabled = !ok;
  $('#supprimer-evenement').disabled = !ok;
}
$('#confirmation').addEventListener('input', activerEffacement);

/** Vide un dossier du stockage, y compris les fichiers qu'aucune ligne ne cite plus. */
async function viderDossier(bucket) {
  for (let tour = 0; tour < 100; tour++) {
    const noms = await api.lister(bucket, evenement.id);
    if (!noms.length) return;
    await api.retirer(bucket, noms.map((n) => `${evenement.id}/${n}`));
  }
  throw new Refus('Des fichiers restent dans le stockage. Recommencez l’effacement.');
}

/** Efface les photos. L'événement est fermé le temps de l'opération : rien n'arrive entre-temps. */
async function effacerPhotos({ rouvrir }) {
  const filtre = `id=eq.${evenement.id}`;
  const toutes = await api.lireTout('captures', `select=id,statut&evenement_id=eq.${evenement.id}&order=id`);
  const oubliees = toutes.filter((c) => c.statut === 'recue' && !telechargees.has(c.id)).length;
  if (oubliees && !$('#sans-zip').checked) {
    throw new Refus(`Rien n’est effacé : ${accorder(oubliees, 'photo(s)')} hors de votre dernier ZIP. Téléchargez à nouveau le ZIP, ou cochez « Effacer sans tout télécharger ».`);
  }
  if (!evenement.clos) await api.modifier('evenements', filtre, { clos: true });
  try {
    // Les fichiers d'abord : si l'effacement échoue, la liste reste et on peut recommencer.
    await viderDossier('photos');
    await api.supprimer('captures', `evenement_id=eq.${evenement.id}`);
  } finally {
    if (!evenement.clos && rouvrir) await api.modifier('evenements', filtre, { clos: false });
  }
  return toutes.length;
}

$('#effacer-photos').addEventListener('click', () => essayer(async () => {
  const nombre = await effacerPhotos({ rouvrir: true });
  $('#confirmation').value = '';
  $('#sans-zip').checked = false;
  activerEffacement();
  await chargerPhotos();
  avis(`${accorder(nombre, 'photo(s) effacée(s)')}.${evenement.clos ? '' : ' L’événement reste ouvert.'}`);
}));

$('#supprimer-evenement').addEventListener('click', () => essayer(async () => {
  await effacerPhotos({ rouvrir: false });
  await viderDossier('cadres');
  await api.supprimer('evenements', `id=eq.${evenement.id}`);
  await afficherListe();
  avis('Événement supprimé.');
}));

// ---------------------------------------------------------------- démarrage

// Un fichier glissé sur une zone d'import : le champ, invisible, le reçoit comme s'il avait été choisi.
for (const zone of $$('.depot')) {
  for (const geste of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    zone.addEventListener(geste, () => zone.classList.toggle('survole', geste === 'dragenter' || geste === 'dragover'));
  }
}

if (!api.configure()) {
  afficherConnexion('Supabase n’est pas encore configuré (fichier js/config.js).');
  $('#vue-connexion button').disabled = true;
} else if (api.restaurerSession()) {
  vue('liste');
  essayer(entrer);
} else {
  afficherConnexion();
}
