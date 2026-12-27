// Réglages d'un événement : valeurs par défaut, profils et texte d'information.
import { t, langue } from './langues.js';
import { FONDS_LOGO } from './logo.js';

// Utilisé par la borne et par l'administration. Aucune dépendance au navigateur.

export const FORMATS = { photo: 'Photo', bande: '4 poses' }; // « bande » : nom interne des 4 poses

/** Un thème donne les couleurs ; le logo se choisit à part. */
export const THEMES = { amlearn: 'AMlearn', apja: 'APJA (école)', fete: 'Fête' };
export const MODES_LOGO = { theme: 'Logo du thème', importe: 'Mon logo importé', aucun: 'Aucun logo' };

/** Cadres fournis avec l'application. */
export const CADRES = {
  classique: 'Classique',
  confettis: 'Confettis',
  sobre: 'Sobre (photo pleine)',
};

export const MAX_CADRES = 6; // cadres fournis et modèles importés confondus
export const MAX_PARTENAIRES = 4;
export const TYPES_MODELE = { dessus: 'Devant les photos', fond: 'Derrière les photos' };

export const BASE = {
  profil: 'soiree',
  sous_titre: '',
  horaire: '',
  lieu: '',
  partenaires: [], // logos montrés à l'accueil : { nom, chemin }
  theme: 'fete',
  logo_mode: 'theme',
  logo: null, // logo importé pour cet événement : { nom, chemin, fond: voir FONDS_LOGO, sombre: illisible sur un fond sombre }
  styles: ['classique'],
  modeles: [], // modèles importés : { nom, type: 'dessus' | 'fond', chemin, texte: étiquette ajoutée ou non }
  formats: ['photo', 'bande'],
  qr: true,
  airdrop: false, // sur une borne iPad : envoi direct à l'iPhone de l'invité
  anglais: true,
  diaporama: true,
  accord_adulte: false,
  validation: false, // l'organisateur valide chaque photo avant le grand écran
  jours_conservation: 30,
  contact: '',
  texte_info: '',
  decompte: 3,
  retour_accueil: 30,
  code_reglages: '', // tiré au hasard par l'administration ; vide : pas de verrou
};

export const PROFILS = {
  scolaire: { nom: 'Événement scolaire ou fête d’école', valeurs: { theme: 'apja', styles: ['confettis'], accord_adulte: true, validation: true, jours_conservation: 14 } },
  portes_ouvertes: { nom: 'Journée portes ouvertes', valeurs: { theme: 'apja', styles: ['classique'], accord_adulte: true, validation: true, jours_conservation: 7 } },
  mariage: { nom: 'Mariage', valeurs: { theme: 'fete', styles: ['classique'], accord_adulte: false, validation: false, jours_conservation: 60 } },
  soiree: { nom: 'Soirée privée', valeurs: { theme: 'fete', styles: ['confettis'], accord_adulte: false, validation: false, jours_conservation: 30 } },
  formation: { nom: 'Formation', valeurs: { theme: 'amlearn', styles: ['classique'], accord_adulte: false, validation: false, jours_conservation: 14 } },
  salon: { nom: 'Salon professionnel', valeurs: { theme: 'amlearn', styles: ['sobre'], accord_adulte: false, validation: false, jours_conservation: 30 } },
};

const borner = (valeur, min, max, defaut) => {
  const n = Number.parseInt(valeur, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut;
};

/** Complète et assainit des réglages venus de la base ou d'une ancienne version. */
export function completer(recus) {
  const r = { ...BASE, ...(recus || {}) };
  r.formats = Object.keys(FORMATS).filter((f) => Array.isArray(r.formats) && r.formats.includes(f));
  if (!r.formats.length) r.formats = ['photo'];
  if (!THEMES[r.theme]) r.theme = BASE.theme;
  if (!PROFILS[r.profil]) r.profil = BASE.profil;
  r.modeles = (Array.isArray(r.modeles) ? r.modeles : [])
    .filter((m) => m && typeof m.chemin === 'string' && m.chemin && TYPES_MODELE[m.type])
    .slice(0, MAX_CADRES)
    .map((m) => ({ nom: String(m.nom || 'Modèle').slice(0, 40), type: m.type, chemin: m.chemin, texte: m.texte === true }));
  r.logo = r.logo && typeof r.logo.chemin === 'string' && r.logo.chemin
    ? {
      nom: String(r.logo.nom || 'Logo').slice(0, 40),
      chemin: r.logo.chemin,
      fond: Object.hasOwn(FONDS_LOGO, r.logo.fond) ? r.logo.fond : 'auto',
      sombre: r.logo.sombre !== false,
    } : null;
  if (!Object.hasOwn(MODES_LOGO, r.logo_mode) || (r.logo_mode === 'importe' && !r.logo)) r.logo_mode = 'theme';
  r.partenaires = (Array.isArray(r.partenaires) ? r.partenaires : [])
    .filter((p) => p && typeof p.chemin === 'string' && p.chemin)
    .slice(0, MAX_PARTENAIRES)
    .map((p) => ({ nom: String(p.nom || 'Partenaire').slice(0, 40), chemin: p.chemin }));
  r.styles = Object.keys(CADRES)
    .filter((s) => Array.isArray(r.styles) && r.styles.includes(s))
    .slice(0, MAX_CADRES - r.modeles.length);
  if (!r.styles.length && !r.modeles.length) r.styles = ['classique'];
  for (const cle of ['qr', 'airdrop', 'anglais', 'diaporama', 'accord_adulte', 'validation']) r[cle] = r[cle] === true;
  for (const cle of ['sous_titre', 'horaire', 'lieu', 'contact', 'texte_info', 'code_reglages']) {
    r[cle] = typeof r[cle] === 'string' ? r[cle] : '';
  }
  r.jours_conservation = borner(r.jours_conservation, 1, 3650, BASE.jours_conservation);
  r.decompte = borner(r.decompte, 1, 10, BASE.decompte);
  r.retour_accueil = borner(r.retour_accueil, 10, 600, BASE.retour_accueil);
  return r;
}

export const reglagesDuProfil = (profil) =>
  completer({ ...BASE, ...(PROFILS[profil]?.valeurs || {}), profil });

/** Dernier jour de conservation, comme date_limite dans schema.sql. Vide si l'événement n'a pas de date. */
function dateLimite(iso, jours) {
  const [a, m, j] = String(iso || '').slice(0, 10).split('-').map(Number);
  return a && m && j ? new Date(Date.UTC(a, m - 1, j + jours)).toISOString() : '';
}

/**
 * Information donnée aux invités : des faits, rédigés d'après les options activées et les durées choisies.
 * @param {string} [date] date de l'événement (AAAA-MM-JJ)
 */
export function texteInformation(reglages, date) {
  const r = completer(reglages);
  if (r.texte_info.trim()) return r.texte_info.trim();
  const lignes = [t('info_effacer', r.retour_accueil), t('info_garder'), t('info_lien', r.qr)];
  if (r.airdrop) lignes.push(t('info_airdrop'));
  lignes.push(t('info_organisateur'));
  if (r.diaporama) lignes.push(t(r.validation ? 'info_ecran_validation' : 'info_ecran'));
  lignes.push(t('info_conservation', r.jours_conservation, dateFrancaise(dateLimite(date, r.jours_conservation), langue())));
  lignes.push(t('info_retrait', r.contact.trim()));
  return lignes.join('\n');
}

/** Secondes laissées à l'invité pendant un envoi par AirDrop : il règle son iPhone sans toucher la borne. */
export const attenteAirdrop = (retour) => Math.max(120, retour * 2);

/** Ce que fera la borne, pour l'organisateur : les durées et le code tels qu'il vient de les taper. */
export function texteBorne(reglages) {
  const r = completer(reglages);
  const secondes = (n) => `${n} seconde${n > 1 ? 's' : ''}`;
  const avant = r.formats.length > 1 ? 'la photo et avant chacune des 4 poses' : r.formats[0] === 'bande' ? 'chacune des 4 poses' : 'la photo';
  const lignes = [
    `Compte à rebours de ${secondes(r.decompte)} avant ${avant}.`,
    // Voir l'inactivité dans borne.js : le dernier écran reste deux fois plus longtemps.
    `Si l’invité ne touche plus à rien, retour à l’accueil après ${secondes(r.retour_accueil)}, ou ${secondes(r.retour_accueil * 2)} sur ${r.qr ? 'l’écran du code QR, le temps de sortir son téléphone' : 'le dernier écran'}. Une photo pas encore gardée est alors effacée.`,
  ];
  if (r.airdrop) lignes.push(`Sur une borne iPad, ce délai passe à ${secondes(attenteAirdrop(r.retour_accueil))} pendant un envoi par AirDrop, le temps de régler l’iPhone.`);
  if (r.code_reglages) lignes.push(`Pour ouvrir les réglages sur la borne : touchez ${r.logo_mode === 'aucun' ? 'le mot « Photobooth »' : 'le logo'} de l’accueil, puis tapez ${r.code_reglages}.`);
  return lignes.join('\n');
}

/** Date en toutes lettres, en français sauf demande contraire. */
export function dateFrancaise(iso, langueVoulue = 'fr') {
  if (!iso) return '';
  const [a, m, j] = String(iso).slice(0, 10).split('-').map(Number);
  if (!a || !m || !j) return '';
  return new Intl.DateTimeFormat(langueVoulue === 'en' ? 'en-GB' : 'fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(a, m - 1, j, 12));
}
