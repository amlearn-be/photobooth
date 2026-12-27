// La borne : liaison à un événement, parcours de l'invité, réglages protégés.
import * as api from './api.js';
import * as file from './file_attente.js';
import * as envoi from './envoi.js';
import * as camera from './camera.js';
import { composer, couleursDe, zones, silhouettes, enJpeg } from './montage.js';
import { zip } from './zip.js';
import { completer, reglagesDuProfil, texteInformation, dateFrancaise, attenteAirdrop, THEMES, CADRES } from './reglages.js';
import { t, langue, choisirLangue } from './langues.js';
// « bande » désigne les 4 poses, en grille 2 × 2.
import { $, el, accorder, pause, appliquerTheme, adresseDuSite, dessinerQR, telecharger, confirmerDeuxFois, enregistrerServiceWorker, basculerPleinEcran, icone, ecrireNom, IPAD, LOGOS_CADRE, LOGOS_CLAIRS } from './commun.js';

/** Une page ne peut pas appeler AirDrop : elle ouvre la fenêtre de partage d'Apple, qui le contient. */
const AIRDROP = IPAD && Boolean(navigator.canShare?.({ files: [new File([], 'photo.jpg', { type: 'image/jpeg' })] }));

const video = $('#video');
const etat = {
  evenement: null,
  demo: false,
  images: { logo: null, logoClair: null, logoImporte: null, modeles: new Map(), partenaires: new Set() }, // fichiers importés, par chemin
  silhouettes: [],    // personnages des aperçus, aux couleurs du thème
  ecran: '',
  format: 'photo',
  cadre: null,        // cadre choisi par l'invité
  blob: null,
  url: null,
  capture: null,      // identifiant de la photo gardée, tant que l'invité est là
  retrait: false,     // l'invité a demandé de ne plus afficher sa photo
  sequence: 0,        // change pour interrompre une prise de vue en cours
  occupe: false,
  activite: Date.now(),
  arrivee: 0,         // moment où l'écran courant est apparu
};

// ---------------------------------------------------------------- préférences de cet appareil

const CLE_PREFS = 'photobooth_borne';
const prefs = {
  borne: `borne-${crypto.randomUUID().slice(0, 4)}`,
  camera: '',
  miroir: false,
  pleinEcran: !IPAD,  // sur iPad, Apple y pose une croix en haut à gauche, par-dessus « Annuler »
  demoTheme: 'fete',
  essais: 0,          // codes de réglage faux, de suite
  bloqueJusqua: 0,
};
try { Object.assign(prefs, JSON.parse(localStorage.getItem(CLE_PREFS))); } catch { /* valeurs par défaut */ }
const garderPrefs = () => {
  try { localStorage.setItem(CLE_PREFS, JSON.stringify(prefs)); } catch { /* stockage bloqué */ }
};
garderPrefs();

// ---------------------------------------------------------------- événement

const evenementDemo = () => ({
  id: 'demo',
  code: '',
  nom: 'Votre événement',
  date_evenement: new Date().toLocaleDateString('sv-SE'), // date d'ici, au format de la base
  reglages: completer({
    ...reglagesDuProfil('soiree'),
    theme: prefs.demoTheme,
    styles: Object.keys(CADRES),
    sous_titre: 'Démonstration',
    qr: false,
    airdrop: true, // pour l'essayer sur un iPad sans événement
    code_reglages: '',
  }),
});

async function chargerImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Image importée (modèle ou logo) : gardée sur l'appareil pour servir hors ligne. */
async function chargerImportee(chemin) {
  const cle = `cadre:${chemin}`;
  try {
    const garde = await file.rappeler(cle);
    if (garde) {
      try { return await createImageBitmap(garde); } catch { await file.oublier(cle); } // illisible : à redemander
    }
    const reponse = await fetch(api.urlPublique('cadres', chemin), { signal: AbortSignal.timeout(15000) });
    if (!reponse.ok) return null;
    const blob = await reponse.blob();
    const image = await createImageBitmap(blob);
    await file.noter(cle, blob);
    return image;
  } catch (e) {
    console.warn('Image importée indisponible', e);
    return null;
  }
}

async function installer(evenement) {
  const reglages = completer(evenement.reglages);
  etat.evenement = { ...evenement, reglages };
  await installerLogo(reglages);
  const modeles = new Map();
  for (const m of reglages.modeles) {
    const image = await chargerImportee(m.chemin);
    if (image) modeles.set(m.chemin, image);
  }
  etat.images.modeles = modeles;
  await montrerPartenaires(reglages.partenaires);

  ecrireNom($('#titre'), evenement.nom);
  $('#soustitre').textContent = reglages.sous_titre;
  textesAccueil();
  etat.silhouettes = silhouettes(couleursDe());
  montrerExemple();
  document.title = `Photobooth · ${evenement.nom}`;
}

/** Copie d'une image, ramenée à une hauteur maximale. */
function copieReduite(image, hauteurMax) {
  const toile = document.createElement('canvas');
  const k = Math.min(1, hauteurMax / image.height);
  toile.width = Math.max(1, Math.round(image.width * k));
  toile.height = Math.max(1, Math.round(image.height * k));
  const g = toile.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, toile.width, toile.height);
  return toile;
}

/** Couleurs du thème et logo de l'événement, à l'accueil et pour les photos. */
async function installerLogo(reglages) {
  const { theme, logo_mode: mode, logo } = reglages;
  const { images } = etat;
  images.logo = null;
  images.logoClair = null;
  images.logoImporte = null;
  if (mode === 'importe') {
    // Pas encore téléchargé : aucun logo plutôt que celui d'une autre école. La borne réessaie chaque minute.
    const image = await chargerImportee(logo.chemin);
    images.logo = image && copieReduite(image, 400);
    images.logoImporte = image ? logo : null;
    appliquerTheme(theme, $('#logo'), image ? { ...logo, src: images.logo.toDataURL() } : null);
  } else {
    appliquerTheme(theme, $('#logo'), mode === 'aucun' ? null : undefined);
    if (mode === 'theme') {
      const charger = (adresse) => (adresse ? chargerImage(adresse).catch(() => null) : null);
      [images.logo, images.logoClair] = await Promise.all([charger(LOGOS_CADRE[theme]), charger(LOGOS_CLAIRS[theme])]);
    }
  }
  $('#sans-logo').hidden = !$('#logo').hidden;
}

async function montrerPartenaires(partenaires) {
  const logos = [];
  const recus = new Set();
  for (const p of partenaires) {
    const image = await chargerImportee(p.chemin);
    if (!image) continue;
    const toile = copieReduite(image, 160); // le double de la hauteur affichée, pour rester net
    toile.setAttribute('role', 'img');
    toile.setAttribute('aria-label', p.nom);
    logos.push(toile);
    recus.add(p.chemin);
  }
  etat.images.partenaires = recus;
  $('#logos-partenaires').replaceChildren(...logos);
  $('#partenaires').hidden = !logos.length;
}

/** Aperçu réduit d'un format dans un cadre, avec les personnages dessinés. */
function apercu(format, choix, largeur = 640) {
  const entiere = composer(format, format === 'bande' ? etat.silhouettes : [etat.silhouettes[0]], optionsMontage(choix));
  const toile = document.createElement('canvas');
  toile.width = largeur;
  toile.height = largeur * 0.75;
  const g = toile.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(entiere, 0, 0, toile.width, toile.height);
  return toile;
}

/** Sur l'accueil : ce que l'invité emportera, dans les vrais cadres de l'événement. */
function montrerExemple() {
  const cadres = cadresProposes();
  const { formats } = etat.evenement.reglages;
  // Le premier dessiné passe dessous.
  $('#exemple').replaceChildren(...[...formats].reverse().map((f, i) => apercu(f, cadres[(formats.length - 1 - i) % cadres.length], 800)));
}

/** Textes de l'accueil qui dépendent de l'événement et de la langue. */
function textesAccueil() {
  if (!etat.evenement) return;
  const { reglages, date_evenement: date, clos } = etat.evenement;
  $('#faits').replaceChildren(...[['calendrier', dateFrancaise(date, langue())], ['horloge', reglages.horaire], ['lieu', reglages.lieu]]
    .filter(([, texte]) => texte)
    .map(([nom, texte]) => el('span', {}, icone(nom), texte)));
  $('#annonce-ecran').textContent = clos ? t('evenement_clos') : t('accord_personnes', reglages.diaporama);
  $('#annonce-ecran').classList.toggle('clos', Boolean(clos));
  $('#commencer').hidden = Boolean(clos);
  $('#langues').hidden = !reglages.anglais;
  // Un paragraphe par ligne : le texte respire, y compris celui écrit par l'organisateur.
  const information = etat.demo ? t('info_demo') : texteInformation({ ...reglages, airdrop: AIRDROP && reglages.airdrop }, date);
  $('#info-texte').replaceChildren(...information.split('\n').filter((ligne) => ligne.trim()).map((ligne) => {
    const paragraphe = document.createElement('p');
    paragraphe.textContent = ligne;
    return paragraphe;
  }));
}

function parler(nouvelle) {
  choisirLangue(nouvelle);
  for (const b of document.querySelectorAll('[data-langue]')) b.setAttribute('aria-pressed', String(b.dataset.langue === langue()));
  textesAccueil();
}
for (const b of document.querySelectorAll('[data-langue]')) b.addEventListener('click', () => parler(b.dataset.langue));

async function relier(code) {
  const recu = await api.rpc('ouvrir_borne', { p_code: code });
  if (!recu) throw new Error('code_inconnu');
  const evenement = { ...recu, code: code.trim().toUpperCase() };
  etat.demo = false;
  await file.noter('evenement', evenement);
  await file.oublier('demo');
  await installer(evenement);
}

/** Relit l'événement pour suivre les changements faits dans l'administration. */
async function actualiser() {
  if (etat.demo || !etat.evenement || !navigator.onLine) return false;
  const { code } = etat.evenement;
  let recu;
  try { recu = await api.rpc('ouvrir_borne', { p_code: code }); } catch { return false; }
  if (etat.ecran !== 'accueil' || etat.evenement?.code !== code) return false;
  if (!recu) {
    await file.oublier('evenement');
    etat.evenement = null;
    afficherLiaison('Le code de cet événement n’est plus valable.');
    return false;
  }
  const evenement = { ...recu, code };
  const { reglages } = etat.evenement;
  const imageManquante = reglages.modeles.some((m) => !etat.images.modeles.has(m.chemin))
    || reglages.partenaires.some((p) => !etat.images.partenaires.has(p.chemin))
    || (reglages.logo_mode === 'importe' && !etat.images.logoImporte);
  if (imageManquante || Boolean(recu.clos) !== Boolean(etat.evenement.clos) || JSON.stringify(completer(recu.reglages)) !== JSON.stringify(reglages)
      || recu.nom !== etat.evenement.nom || recu.date_evenement !== etat.evenement.date_evenement) {
    await file.noter('evenement', evenement);
    await installer(evenement);
  }
  return true;
}

async function demarrerDemo() {
  etat.demo = true;
  await file.noter('demo', true);
  await installer(evenementDemo());
  montrer('accueil');
}

// ---------------------------------------------------------------- écrans

function montrer(nom) {
  etat.ecran = nom;
  document.body.dataset.ecran = nom;
  etat.activite = Date.now();
  etat.arrivee = Date.now();
  $('#retour').hidden = true;
  for (const section of document.querySelectorAll('.ecran')) section.hidden = section.id !== `ecran-${nom}`;
  if (nom === 'accueil' || nom === 'liaison') camera.arreter();
  if (nom === 'accueil') garderEcranAllume();
}

// Un double appui ne doit pas répondre à la question de l'écran suivant.
document.addEventListener('click', (e) => {
  if (e.isTrusted && Date.now() - etat.arrivee < 400 && e.target.closest('.ecran')) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);

function afficherLiaison(message = '') {
  parler('fr');
  appliquerTheme('amlearn');
  const pret = api.configure();
  $('#form-liaison').hidden = !pret;
  $('#liaison-message').textContent = message || (pret ? '' : 'Supabase n’est pas encore configuré\u00A0: seule la démonstration est disponible.');
  montrer('liaison');
}

$('#form-liaison').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('#code').value.trim();
  const message = $('#liaison-message');
  if (!code) return;
  message.textContent = 'Recherche de l’événement…';
  message.classList.remove('erreur');
  try {
    await relier(code);
    $('#code').value = '';
    montrer('accueil');
  } catch (erreur) {
    message.classList.add('erreur');
    message.textContent = erreur.message === 'code_inconnu'
      ? 'Code inconnu. Vérifiez-le dans l’administration.'
      : 'Impossible de joindre le serveur. Vérifiez la connexion.';
  }
});
$('#essai').addEventListener('click', demarrerDemo);

// ---------------------------------------------------------------- prise de vue

function preparerPleinEcran() {
  if (prefs.pleinEcran && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.()
      .then(() => navigator.keyboard?.lock?.(['Escape']))
      .catch(() => { /* refusé : la borne marche quand même */ });
  }
}

let veille = null;
async function garderEcranAllume() {
  try {
    if (!veille || veille.released) veille = await navigator.wakeLock?.request('screen');
  } catch { /* refusé quand la page n'est pas visible */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && etat.evenement) garderEcranAllume();
});

const ICONES_FORMAT = { photo: 'photo', bande: 'grille' };

/** Carte à toucher : l'image sur le mur, le nom dessous. */
const carte = (attributs, image, ...nom) => el('button', { type: 'button', ...attributs }, el('span', { classe: 'mur' }, image), el('span', { classe: 'nom' }, ...nom));

function commencer() {
  if (etat.ecran !== 'accueil' || etat.evenement.clos) return;
  $('#effacee').textContent = '';
  preparerPleinEcran();
  garderEcranAllume();
  const { formats } = etat.evenement.reglages;
  if (formats.length === 1) { choisirFormat(formats[0]); return; }
  const [cadre] = cadresProposes();
  $('#choix-formats').dataset.nombre = formats.length;
  $('#choix-formats').replaceChildren(...formats.map((f) => carte({ 'data-format': f, onclick: () => choisirFormat(f) },
    apercu(f, cadre, 960), icone(ICONES_FORMAT[f]), el('span', {}, t(f), el('small', { texte: t(`${f}_aide`) })))));
  montrer('choix');
}

/** Modèles importés d'abord, puis les cadres fournis cochés. */
function cadresProposes() {
  const { reglages } = etat.evenement;
  const liste = [
    ...reglages.modeles.filter((m) => etat.images.modeles.has(m.chemin))
      .map((m) => ({ nom: m.nom, modele: { type: m.type, texte: m.texte, image: etat.images.modeles.get(m.chemin) } })),
    ...reglages.styles.map((s) => ({ nom: t(s), cadre: s, modele: null })),
  ];
  return liste.length ? liste : [{ nom: t('classique'), cadre: 'classique', modele: null }];
}

function optionsMontage(choix = etat.cadre) {
  const { evenement, images } = etat;
  return {
    cadre: choix.cadre,
    modele: choix.modele,
    titre: evenement.nom,
    sousTitre: evenement.reglages.sous_titre,
    date: dateFrancaise(evenement.date_evenement),
    couleurs: couleursDe(),
    logo: images.logo,
    logoClair: images.logoClair,
    logoImporte: images.logoImporte,
  };
}

/** S'il y a plusieurs cadres, l'invité choisit ; sinon la prise de vue commence. */
function choisirFormat(format) {
  etat.format = format;
  const liste = cadresProposes();
  if (liste.length === 1) {
    [etat.cadre] = liste;
    lancerPrise(format);
    return;
  }
  $('#choix-cadres').dataset.nombre = liste.length;
  $('#choix-cadres').replaceChildren(...liste.map((choix, i) => carte({
    'data-cadre': String(i),
    onclick: () => { etat.cadre = choix; lancerPrise(format); },
  }, apercu(format, choix), choix.nom)));
  montrer('modele');
}

function effet(element, classe) {
  element.classList.remove(classe);
  void element.offsetWidth; // relance l'animation
  element.classList.add(classe);
}

async function decompter(secondes, interrompu) {
  const chiffre = $('#decompte');
  for (let s = secondes; s > 0; s--) {
    chiffre.textContent = s;
    effet(chiffre, 'bat');
    await pause(1000);
    if (interrompu()) return false;
  }
  chiffre.textContent = '';
  return true;
}

function saisir() {
  if (!camera.active()) throw new DOMException('Caméra débranchée', 'NotReadableError');
  return camera.saisir(video, { miroir: prefs.miroir });
}

async function lancerPrise(format) {
  const jeton = ++etat.sequence;
  const interrompu = () => jeton !== etat.sequence;
  const { reglages } = etat.evenement;
  etat.format = format;
  const emplacement = zones(format, etat.cadre.cadre, Boolean(etat.cadre.modele))[0];
  $('#prise').style.setProperty('--ratio', emplacement.w / emplacement.h);
  $('#ecran-prise').classList.remove('en-panne');
  $('#vignettes').replaceChildren();
  $('#decompte').textContent = '';
  $('#reessayer-camera').hidden = true;
  $('#utiliser-demo').hidden = true;
  const consigne = $('#consigne');
  consigne.textContent = t('camera_prepare');
  montrer('prise');

  try {
    if (!camera.active()) await camera.demarrer(video, prefs.camera);
    if (interrompu()) {
      // Annulé pendant le démarrage : la caméra ne reste pas allumée à l'accueil.
      if (etat.ecran === 'accueil') camera.arreter();
      return;
    }

    const poses = format === 'bande' ? 4 : 1;
    const images = [];
    const places = poses > 1 ? [1, 2, 3, 4].map((n) => el('span', { texte: String(n) })) : [];
    $('#vignettes').replaceChildren(...places);
    for (let i = 0; i < poses; i++) {
      places[i]?.classList.add('en-cours');
      consigne.textContent = poses > 1 ? t('pose', i + 1, poses) : t('regardez');
      if (!(await decompter(reglages.decompte, interrompu))) return;
      effet($('#flash'), 'eclair');
      images.push(saisir());
      if (poses > 1) {
        const vignette = document.createElement('canvas');
        vignette.width = 240;
        vignette.height = Math.round((240 * images[i].height) / images[i].width);
        vignette.getContext('2d').drawImage(images[i], 0, 0, vignette.width, vignette.height);
        places[i].classList.remove('en-cours');
        places[i].replaceChildren(vignette);
      }
      await pause(500);
      if (interrompu()) return;
    }
    consigne.textContent = t('preparation');
    const blob = await enJpeg(composer(format, images, optionsMontage()));
    if (interrompu()) return;
    montrerResultat(blob);
  } catch (e) {
    if (interrompu()) return;
    console.warn(e);
    camera.arreter();
    $('#decompte').textContent = '';
    consigne.textContent = camera.messageErreur(e);
    $('#ecran-prise').classList.add('en-panne');
    $('#reessayer-camera').hidden = false;
    // Jamais dans un vrai événement : la photo d'un inconnu partirait sur le grand écran.
    $('#utiliser-demo').hidden = !etat.demo;
    etat.activite = Date.now();
  }
}

function liberer() {
  if (etat.url) URL.revokeObjectURL(etat.url);
  etat.url = null;
  etat.blob = null;
}

function montrerResultat(blob) {
  liberer();
  etat.blob = blob;
  etat.url = URL.createObjectURL(blob);
  $('#resultat').src = etat.url;
  $('#resultat-message').textContent = '';
  // L'accord pour le grand écran se donne ici, la photo sous les yeux.
  const { reglages } = etat.evenement;
  const demande = reglages.diaporama;
  $('#garder-ecran').hidden = !demande;
  $('#garder-prive').hidden = !demande;
  $('#garder').hidden = demande;
  $('#ligne-accord').hidden = !(demande && reglages.accord_adulte);
  $('#accord').checked = false;
  montrer('resultat');
}

// ---------------------------------------------------------------- garder et emporter

const nomFichier = () => `photobooth_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`;

/** @param {boolean} publier vrai si l'invité a choisi le grand écran */
async function garder(publier) {
  if (etat.occupe || !etat.blob) return;
  const accord = publier && $('#accord').checked;
  if (publier && etat.evenement.reglages.accord_adulte && !accord) {
    $('#resultat-message').textContent = t('accord_manquant');
    return;
  }
  etat.occupe = true;
  try {
    const id = crypto.randomUUID();
    etat.capture = null;
    if (!etat.demo) {
      await file.ajouter({
        id,
        code: etat.evenement.code,
        evenement_id: etat.evenement.id,
        format: etat.format,
        blob: etat.blob,
        prise_le: new Date().toISOString(),
        borne: prefs.borne,
        envoye: false,
        termine: false,
        // « Non » est déjà l'état du serveur : rien à lui dire dans ce cas.
        publication: { publier, accord, a_envoyer: publier },
      });
      etat.capture = id;
    }
    preparerEmporter(id, publier);
    montrer('emporter');
    if (!etat.demo) envoi.synchroniser();
  } catch (e) {
    console.error(e);
    $('#resultat-message').textContent = t('enregistrement_impossible');
  } finally {
    etat.occupe = false;
  }
}

function preparerEmporter(id, publier) {
  const { reglages } = etat.evenement;
  etat.retrait = false;
  const enLigne = !etat.demo;
  const avecQR = enLigne && reglages.qr;
  $('#apercu').src = etat.url;
  $('#bloc-qr').hidden = !avecQR;
  $('#merci').hidden = avecQR;
  $('#merci').textContent = t(etat.demo ? 'merci_demo' : 'merci');
  if (avecQR) dessinerQR($('#qr'), adresseDuSite(`photo.html?id=${id}${langue() === 'fr' ? '' : `&l=${langue()}`}`));
  $('#recevoir-airdrop').hidden = !(AIRDROP && reglages.airdrop);
  $('#bloc-diaporama').hidden = !(enLigne && publier);
  $('#statut-diaporama').textContent = t(reglages.validation ? 'passera_validation' : 'passera');
  $('#retirer-ecran').hidden = false;
  $('#telecharger').hidden = enLigne;
  direEnvoi('envoi_en_cours');
}

/** L'état de l'envoi, avec sa pastille de couleur. */
function direEnvoi(cle) {
  $('#statut-envoi').textContent = t(cle);
  $('#statut-envoi').dataset.etat = { en_ligne: 'ligne', envoi_refuse: 'panne' }[cle] || 'envoi';
}

async function afficherStatutEnvoi(general) {
  const badge = $('#etat');
  const morceaux = [];
  if (general.joignable === false) morceaux.push('Hors ligne');
  if (general.enAttente && (general.joignable === false || general.enErreur)) morceaux.push(`${general.enAttente} en attente`);
  badge.hidden = etat.demo || !morceaux.length;
  badge.replaceChildren(icone(general.joignable === false ? 'horsligne' : 'attention'), morceaux.join(' · '));
  if ($('#reglages').open) texteEtatEnvoi(general);

  const id = etat.capture;
  if (etat.ecran !== 'emporter' || !id) return;
  const capture = await file.lire(id);
  if (id !== etat.capture || !capture) return;
  direEnvoi(capture.envoye ? 'en_ligne'
    : capture.erreur ? 'envoi_refuse'
      : general.joignable === false ? 'sans_internet' : 'envoi_en_cours');
  // Le retrait n'est annoncé comme fait qu'une fois reçu par le serveur.
  if (etat.retrait && !capture.publication.a_envoyer) $('#statut-diaporama').textContent = t('retrait_fait');
}
envoi.surChangement(afficherStatutEnvoi);

// Changer d'avis reste aussi simple que dire oui.
$('#retirer-ecran').addEventListener('click', async () => {
  const id = etat.capture;
  if (!id) return;
  etat.retrait = true;
  $('#statut-diaporama').textContent = t('retrait_demande');
  $('#retirer-ecran').hidden = true;
  await file.modifier(id, (c) => { c.publication = { publier: false, accord: false, a_envoyer: true }; });
  envoi.synchroniser();
});

$('#telecharger').addEventListener('click', () => telecharger(etat.blob, nomFichier()));

$('#recevoir-airdrop').addEventListener('click', () => {
  $('#airdrop-message').textContent = '';
  $('#airdrop-envoyer').disabled = false;
  $('#airdrop').showModal();
});
$('#airdrop-envoyer').addEventListener('click', async () => {
  const visite = etat.sequence;
  $('#airdrop-message').textContent = '';
  $('#airdrop-envoyer').disabled = true;
  let erreur = null;
  try {
    await navigator.share({ files: [new File([etat.blob], nomFichier(), { type: 'image/jpeg' })] });
  } catch (e) {
    erreur = e;
  }
  if (visite !== etat.sequence) return; // cet invité est déjà parti
  etat.activite = Date.now();
  $('#airdrop-envoyer').disabled = false;
  if (!erreur) {
    $('#airdrop').close();
  } else if (erreur.name !== 'AbortError') { // AbortError : fenêtre d'Apple fermée sans rien envoyer
    console.warn(erreur);
    $('#airdrop-message').textContent = t($('#bloc-qr').hidden ? 'airdrop_panne' : 'airdrop_panne_qr');
  }
});

/** Fin de la visite : plus rien de l'invité ne reste à l'écran. */
async function terminer() {
  const id = etat.capture;
  etat.capture = null;
  etat.sequence++;
  $('#airdrop').close();
  $('#apercu').removeAttribute('src');
  $('#resultat').removeAttribute('src');
  $('#qr').replaceChildren();
  $('#vignettes').replaceChildren();
  liberer();
  document.activeElement?.blur();
  parler('fr'); // l'invité suivant retrouve le français
  montrer('accueil');
  if (id) {
    await file.modifier(id, (c) => { c.termine = true; });
    envoi.synchroniser();
  }
  actualiser();
}

$('#commencer').addEventListener('click', commencer);
$('#annuler-choix').addEventListener('click', terminer);
$('#annuler-modele').addEventListener('click', terminer);
$('#annuler-prise').addEventListener('click', terminer);
$('#reessayer-camera').addEventListener('click', () => lancerPrise(etat.format));
$('#utiliser-demo').addEventListener('click', async () => {
  if (!etat.demo) return;
  const jeton = ++etat.sequence;
  const { format } = etat;
  const sources = ['img/demo/demo_1.jpg', 'img/demo/demo_2.jpg', 'img/demo/demo_3.jpg', 'img/demo/demo_4.jpg'];
  const nombre = format === 'bande' ? 4 : 1;
  try {
    const images = await Promise.all(sources.slice(0, nombre).map((s) => chargerImage(s)));
    const blob = await enJpeg(composer(format, images, optionsMontage()));
    if (jeton === etat.sequence) montrerResultat(blob);
  } catch (e) {
    console.warn(e);
    if (jeton === etat.sequence) $('#consigne').textContent = t('exemple_absent');
  }
});
$('#recommencer').addEventListener('click', () => { if (!etat.occupe) lancerPrise(etat.format); });
// La photo n'existe encore qu'en mémoire : terminer() l'efface, rien n'est écrit ni envoyé.
let finAnnonce = null;
$('#ne-pas-garder').addEventListener('click', () => {
  if (etat.occupe) return;
  const confirmation = t('effacee'); // dans la langue de l'invité qui part
  terminer();
  $('#effacee').textContent = confirmation;
  clearTimeout(finAnnonce);
  finAnnonce = setTimeout(() => { $('#effacee').textContent = ''; }, 8000);
});
$('#garder').addEventListener('click', () => garder(false));
$('#garder-prive').addEventListener('click', () => garder(false));
$('#garder-ecran').addEventListener('click', () => garder(true));
$('#terminer').addEventListener('click', terminer);
$('#voir-info').addEventListener('click', () => $('#info').showModal());

// ---------------------------------------------------------------- inactivité et clavier

for (const type of ['pointerdown', 'keydown', 'input']) {
  document.addEventListener(type, () => { etat.activite = Date.now(); }, true);
}

setInterval(() => {
  if (!etat.evenement) return;
  const ecart = (Date.now() - etat.activite) / 1000;
  const delai = etat.evenement.reglages.retour_accueil;
  if ($('#info').open && ecart > delai) $('#info').close();
  if ($('#reglages').open) { if (ecart > ($('#panneau-reglages').hidden ? 20 : 120)) $('#reglages').close(); return; }
  if (etat.ecran === 'accueil' && langue() !== 'fr' && ecart > delai) parler('fr');
  const attend = ['choix', 'modele', 'resultat', 'emporter'].includes(etat.ecran)
    || (etat.ecran === 'prise' && !$('#reessayer-camera').hidden);
  if (!attend || etat.occupe) return;
  // Le code QR reste deux fois plus longtemps : il faut sortir son téléphone.
  const duree = delai * (etat.ecran === 'emporter' ? 2 : 1);
  if ($('#airdrop').open) {
    // L'invité règle son iPhone, et la page ne voit pas ce qu'il touche dans la fenêtre d'Apple.
    $('#retour').hidden = true;
    if (ecart < attenteAirdrop(delai)) return;
    $('#airdrop').close();
    etat.activite = Date.now() - (duree - 15) * 1000; // il reste 15 secondes, annoncées comme d'habitude
    return;
  }
  const reste = Math.ceil(duree - ecart);
  $('#retour').hidden = reste > 15;
  $('#retour').textContent = t(etat.ecran === 'resultat' ? 'retour_efface' : 'retour', Math.max(reste, 0));
  if (reste <= 0) terminer();
}, 500);

// Un bouton USB ou la touche Entrée lancent la borne.
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.altKey && e.code === 'KeyP') { ouvrirReglages(); return; }
  if (document.querySelector('dialog[open]') || (e.key !== 'Enter' && e.key !== ' ')) return;
  if (e.target.closest('button, input, select, a')) return;
  if (etat.ecran === 'accueil') { e.preventDefault(); commencer(); }
});

document.addEventListener('contextmenu', (e) => e.preventDefault());
// Le bouton « Précédent » ne quitte pas la borne (activé au démarrage).
window.addEventListener('popstate', () => history.pushState(null, ''));

// ---------------------------------------------------------------- réglages de la borne

// On y entre en touchant le logo de l'accueil. Le code de l'événement les protège.
const ESSAIS_MAX = 5;
const BLOCAGE = 60000;
$('#ouvrir-reglages').addEventListener('click', ouvrirReglages);
$('#reglages-liaison').addEventListener('click', ouvrirReglages);

function ouvrirReglages() {
  const dialogue = $('#reglages');
  if (dialogue.open || etat.ecran === 'prise') return;
  const code = etat.evenement && !etat.demo ? etat.evenement.reglages.code_reglages : '';
  $('#verrou').hidden = !code;
  $('#panneau-reglages').hidden = Boolean(code);
  $('#code-reglages').value = '';
  $('#verrou-message').textContent = '';
  etat.activite = Date.now();
  dialogue.showModal();
  if (!code) remplirReglages();
}

$('#verrou').addEventListener('submit', async (e) => {
  e.preventDefault();
  const saisi = $('#code-reglages').value;
  $('#code-reglages').value = '';
  const attendre = Math.ceil((prefs.bloqueJusqua - Date.now()) / 1000);
  if (attendre > 0) {
    $('#verrou-message').textContent = `Trop d’essais. Réessayez dans ${attendre} s.`;
    return;
  }
  if (saisi !== etat.evenement.reglages.code_reglages) {
    prefs.essais++;
    if (prefs.essais >= ESSAIS_MAX) {
      prefs.essais = 0;
      prefs.bloqueJusqua = Date.now() + BLOCAGE;
    }
    garderPrefs();
    $('#verrou-message').textContent = prefs.bloqueJusqua > Date.now() ? 'Trop d’essais. Réessayez dans une minute.' : 'Code incorrect.';
    return;
  }
  prefs.essais = 0;
  garderPrefs();
  $('#verrou').hidden = true;
  $('#panneau-reglages').hidden = false;
  remplirReglages();
});

const options = (liste, courant) => Object.entries(liste).map(([v, t]) => el('option', { value: v, texte: t, selected: v === courant }));

async function remplirReglages() {
  $('#reglages-evenement').textContent = etat.demo
    ? 'Mode démonstration.'
    : etat.evenement ? `Événement\u00A0: ${etat.evenement.nom}` : 'Aucun événement relié.';
  $('#nom-borne').value = prefs.borne;
  $('#miroir').checked = prefs.miroir;
  $('#plein').checked = prefs.pleinEcran;
  $('#reglages-demo').hidden = !etat.demo;
  $('#demo-theme').replaceChildren(...options(THEMES, prefs.demoTheme));
  $('#reglages-envoi').hidden = etat.demo;
  $('#actualiser').hidden = etat.demo || !etat.evenement;
  $('#quitter').hidden = !etat.evenement;
  texteEtatEnvoi(await envoi.etat());
  const pret = Boolean(navigator.serviceWorker?.controller) && (await caches.keys()).some((n) => n.startsWith('photobooth-'));
  const protege = await navigator.storage?.persisted?.().catch(() => false);
  $('#etat-hors-ligne').textContent = `Mode hors ligne\u00A0: ${pret ? 'prêt' : 'pas encore prêt, rechargez la page avec internet'}.${protege ? '' : ' Le navigateur ne garantit pas de garder les photos en attente si le disque est plein.'}`;

  const liste = await camera.lister().catch(() => []);
  $('#choix-camera').replaceChildren(
    el('option', { value: '', texte: 'Automatique' }),
    ...liste.map((c, i) => el('option', { value: c.deviceId, texte: c.label || `Caméra ${i + 1}`, selected: c.deviceId === prefs.camera })),
  );
}

function texteEtatEnvoi(e) {
  const parties = [e.enAttente ? accorder(e.enAttente, 'photo(s) pas encore envoyée(s)') : 'Tout est envoyé'];
  if (e.enErreur) parties.push(accorder(e.enErreur, 'refusée(s) par le serveur'));
  if (e.derniereErreur) parties.push(`dernière erreur\u00A0: ${e.derniereErreur}`);
  $('#etat-envoi').textContent = `${parties.join(', ')}.`;
  $('#effacer-refusees').hidden = !e.enErreur;
}

// Photos que le serveur n'acceptera jamais (événement supprimé, code changé).
confirmerDeuxFois($('#effacer-refusees'), async () => {
  for (const c of await file.toutes()) {
    if (c.erreur) await file.supprimerSi(c.id, (x) => Boolean(x.erreur));
  }
  texteEtatEnvoi(await envoi.etat());
}, 'Confirmer\u00A0: effacer');

$('#nom-borne').addEventListener('change', (e) => { prefs.borne = e.target.value.trim() || prefs.borne; garderPrefs(); });
$('#choix-camera').addEventListener('change', (e) => { prefs.camera = e.target.value; garderPrefs(); camera.arreter(); });
$('#miroir').addEventListener('change', (e) => { prefs.miroir = e.target.checked; garderPrefs(); });
$('#plein').addEventListener('change', (e) => { prefs.pleinEcran = e.target.checked; garderPrefs(); });
$('#demo-theme').addEventListener('change', async (e) => {
  prefs.demoTheme = e.target.value;
  garderPrefs();
  await installer(evenementDemo());
});
$('#envoyer-maintenant').addEventListener('click', () => envoi.synchroniser({ tout: true }));
$('#sauver-attente').addEventListener('click', async () => {
  const restantes = (await file.toutes()).filter((c) => c.blob);
  if (!restantes.length) { $('#etat-envoi').textContent = 'Aucune photo en attente sur cette borne.'; return; }
  const archive = await zip(restantes.map((c) => ({ nom: `${c.id}.jpg`, blob: c.blob })));
  telecharger(archive, 'photos_en_attente.zip');
});
$('#basculer-plein').addEventListener('click', async () => {
  $('#plein-etat').textContent = '';
  if (!(await basculerPleinEcran())) {
    $('#plein-etat').textContent = 'Ce navigateur n’ouvre pas le plein écran ici. Ouvrez la borne dans Chrome.';
  }
});
$('#actualiser').addEventListener('click', async () => {
  $('#reglages').close();
  if (etat.ecran !== 'accueil') await terminer();
  await actualiser();
});
confirmerDeuxFois($('#quitter'), async () => {
  $('#reglages').close();
  await terminer();
  // Les photos en attente gardent leur code et partiront quand même.
  await file.oublier('evenement');
  await file.oublier('demo');
  etat.evenement = null;
  etat.demo = false;
  afficherLiaison();
}, 'Confirmer\u00A0: quitter');

// ---------------------------------------------------------------- démarrage

async function demarrer() {
  enregistrerServiceWorker();
  navigator.storage?.persist?.();
  // Une visite interrompue par un rechargement est close.
  for (const c of await file.toutes()) {
    if (!c.termine) await file.modifier(c.id, (x) => { x.termine = true; });
  }
  envoi.lancer();

  const code = new URLSearchParams(location.search).get('code');
  if (code) history.replaceState(null, '', location.pathname);
  history.pushState(null, '');
  let message = '';
  const memorise = await file.rappeler('evenement');
  if (code && api.configure()) {
    try {
      await relier(code);
      montrer('accueil');
      return;
    } catch (e) {
      if (e.message === 'code_inconnu') message = 'Code inconnu.';
      // Sans réseau, la borne reprend l'événement qu'elle connaît déjà sous ce code.
      else if (memorise?.code !== code.trim().toUpperCase()) message = 'Impossible de joindre le serveur.';
    }
  }

  if (memorise && !message) {
    await installer(memorise);
    montrer('accueil');
    actualiser();
  } else if (await file.rappeler('demo')) {
    await demarrerDemo();
  } else {
    afficherLiaison(message);
  }
}

setInterval(() => {
  if (etat.ecran !== 'accueil') return;
  garderEcranAllume();
  actualiser();
}, 60000);
demarrer().catch((e) => {
  console.error(e);
  afficherLiaison('La borne n’a pas pu démarrer. Rechargez la page.');
});
