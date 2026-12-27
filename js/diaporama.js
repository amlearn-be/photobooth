// Diaporama pour un second écran : relit la liste toutes les 5 secondes.
import * as api from './api.js';
import { dateFrancaise } from './reglages.js';
import { $, $$, el, appliquerTheme, ecrireNom, logoChoisi, enregistrerServiceWorker, basculerPleinEcran } from './commun.js';

const RELECTURE = 5000;
const DUREE = 6000;
const CLE = 'photobooth_diaporama';

const vues = $$('.vue');
let code = '';
let photos = [];          // identifiant et fichier, de la plus récente à la plus ancienne
let nouvelles = [];       // passent avant les autres
const connues = new Set();
let courante = null;
let position = 0;
let couche = 0;
let suivante = null;      // minuterie d'affichage
let premiereLecture = true;

function afficherConnexion(message = '') {
  $('#connexion').hidden = false;
  $('#scene').hidden = true;
  $('#entete').hidden = true;
  $('#plein').hidden = true;
  document.body.classList.remove('montre');
  $('#message').textContent = message;
}

async function relire() {
  let recu;
  try {
    recu = await api.rpc('lire_diaporama', { p_code: code });
  } catch {
    $('#hors-ligne').hidden = false;
    return true; // coupure : on continue avec les photos déjà chargées
  }
  $('#hors-ligne').hidden = true;
  if (!recu) return false;

  appliquerTheme(recu.theme, $('#logo'), logoChoisi(recu));
  ecrireNom($('#titre'), recu.nom);
  $('#details').replaceChildren(...[recu.sous_titre, dateFrancaise(recu.date_evenement)].filter(Boolean).map((texte) => el('span', { texte })));
  photos = recu.photos;
  const presentes = new Set(photos.map((p) => p.id));
  for (const p of [...photos].reverse()) {
    if (!connues.has(p.id)) {
      connues.add(p.id);
      if (!premiereLecture) nouvelles.push(p);
    }
  }
  nouvelles = nouvelles.filter((p) => presentes.has(p.id));
  for (const id of connues) if (!presentes.has(id)) connues.delete(id);
  premiereLecture = false;
  $('#attente').textContent = !recu.actif
    ? 'Le diaporama est désactivé pour cet événement.'
    : photos.length ? '' : 'Les photos apparaîtront ici.';

  // Une photo retirée ou masquée quitte l'écran tout de suite, même si la suivante charge déjà.
  for (const v of vues) {
    if (!v.dataset.id || presentes.has(v.dataset.id)) continue;
    v.onload = null;
    v.onerror = null;
    v.classList.remove('visible');
    v.removeAttribute('src');
    delete v.dataset.id;
  }
  if (courante && !presentes.has(courante.id)) courante = null;
  if (!courante && photos.length) avancer();
  return true;
}

function avancer() {
  clearTimeout(suivante);
  const prochaine = nouvelles.shift() || photos[position++ % Math.max(photos.length, 1)];
  if (!prochaine) return;
  if (prochaine.id === courante?.id) {
    suivante = setTimeout(avancer, DUREE);
    return;
  }
  const image = vues[1 - couche];
  image.onload = () => {
    vues[couche].classList.remove('visible');
    couche = 1 - couche;
    image.classList.add('visible');
    clearTimeout(suivante);
    suivante = setTimeout(avancer, DUREE);
  };
  // Sans remise à zéro, une photo seule dans la liste ne serait jamais redemandée.
  const redemander = () => { if (courante === prochaine) courante = null; avancer(); };
  image.onerror = () => { clearTimeout(suivante); suivante = setTimeout(redemander, 1000); };
  courante = prochaine;
  image.dataset.id = prochaine.id;
  image.src = api.urlPublique('photos', prochaine.fichier);
  suivante = setTimeout(redemander, DUREE * 3); // secours si l'image ne répond pas
}

async function ouvrir(nouveau) {
  code = nouveau.trim().toUpperCase();
  premiereLecture = true;
  const connu = await relire();
  if (!connu) {
    afficherConnexion('Code inconnu.');
    return;
  }
  if (!$('#titre').textContent) {
    // Le réseau de la salle n'est pas encore là : on réessaie seul.
    afficherConnexion('Impossible de joindre le serveur. Nouvel essai dans 10 secondes.');
    $('#code').value = code;
    setTimeout(() => ouvrir(code), 10000);
    return;
  }
  try { localStorage.setItem(CLE, code); } catch { /* stockage bloqué */ }
  $('#connexion').hidden = true;
  $('#entete').hidden = false;
  $('#scene').hidden = false;
  $('#plein').hidden = false;
  document.body.classList.add('montre');
  garderAllume();
  const boucle = async () => {
    let connu = true;
    try { connu = await relire(); } catch (e) { console.warn('Relecture', e); }
    if (connu) setTimeout(boucle, RELECTURE);
    else afficherConnexion('Ce code n’est plus valable.');
  };
  setTimeout(boucle, RELECTURE);
}

// Le navigateur relâche ce verrou quand la page est masquée : on le redemande à son retour.
const garderAllume = () => { navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !$('#scene').hidden) garderAllume();
});

const pleinEcran = async () => {
  garderAllume();
  $('#plein span').textContent = (await basculerPleinEcran()) ? 'Plein écran' : 'Plein écran indisponible ici\u00A0: ouvrez dans Chrome';
};
$('#plein').addEventListener('click', pleinEcran);
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'f' && !e.target.closest('input')) pleinEcran();
});
$('#form-connexion').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('#code').value.trim()) ouvrir($('#code').value);
});

enregistrerServiceWorker();
const parametre = new URLSearchParams(location.search).get('code');
if (parametre) history.replaceState(null, '', location.pathname); // le code ne reste pas à l'écran
let memorise = '';
try { memorise = localStorage.getItem(CLE) || ''; } catch { /* stockage bloqué */ }
appliquerTheme('fete');
if (!api.configure()) afficherConnexion('Ce site n’est pas encore configuré.');
else if (parametre || memorise) ouvrir(parametre || memorise);
else afficherConnexion();
