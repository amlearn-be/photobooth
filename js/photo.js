// Page ouverte par le code QR.
import * as api from './api.js';
import { dateFrancaise } from './reglages.js';
import { $, appliquerTheme, logoChoisi, telecharger } from './commun.js';
import { t, langue, choisirLangue } from './langues.js';

const parametres = new URLSearchParams(location.search);
choisirLangue(parametres.get('l'));
const ESSAIS_MAX = 60; // dix minutes ; ensuite, le bouton « Vérifier à nouveau »
let essais = 0;
const id = parametres.get('id') || '';
const valide = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
let minuterie = null;
let fichier = null; // la photo, prête à être enregistrée

const dire = (texte) => { $('#message').textContent = texte; };

async function chercher() {
  clearTimeout(minuterie);
  $('#reessayer').hidden = true;
  let vue;
  try {
    vue = await api.rpc('voir_capture', { p_id: id });
  } catch {
    dire(t('page_serveur'));
    return plusTard();
  }
  if (!vue || vue.statut !== 'recue') {
    dire(t('page_pas_arrivee'));
    return plusTard();
  }
  await afficher(vue);
}

function plusTard() {
  $('#reessayer').hidden = false;
  if (++essais < ESSAIS_MAX) minuterie = setTimeout(chercher, 10000);
}

async function afficher(vue) {
  appliquerTheme(vue.theme, $('#logo'), logoChoisi(vue));
  $('#titre').textContent = vue.evenement;
  document.title = `${t('votre_photo')} · ${vue.evenement}`;
  const url = api.urlPublique('photos', vue.fichier);
  try {
    const reponse = await fetch(url);
    if (!reponse.ok) throw new Error(String(reponse.status));
    const blob = await reponse.blob();
    fichier = new File([blob], `photo_${id.slice(0, 8)}.jpg`, { type: 'image/jpeg' });
  } catch {
    dire(t('page_indisponible'));
    $('#reessayer').hidden = false;
    return;
  }
  $('#image').src = URL.createObjectURL(fichier);
  $('#image').hidden = false;
  $('#actions').hidden = false;
  $('#partager').hidden = !navigator.canShare?.({ files: [fichier] });
  dire('');
  $('#limite').textContent = vue.date_limite ? t('page_limite', dateFrancaise(vue.date_limite, langue())) : '';
  $('#retrait').textContent = t('info_retrait', vue.contact);
}

$('#telecharger').addEventListener('click', () => telecharger(fichier, fichier.name));
$('#partager').addEventListener('click', () => navigator.share({ files: [fichier] }).catch(() => {}));
$('#reessayer').addEventListener('click', () => { essais = 0; dire(t('recherche')); chercher(); });

if (!api.configure()) dire('Ce site n’est pas encore configuré.');
else if (!valide) dire(t('page_incomplet'));
else chercher();
