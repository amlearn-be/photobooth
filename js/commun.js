// Petits outils partagés par les quatre pages.
import { CONFIG } from './config.js';
import { urlPublique } from './api.js';
import { plaqueBlanche } from './logo.js';

export const $ = (selecteur, racine = document) => racine.querySelector(selecteur);
export const $$ = (selecteur, racine = document) => [...racine.querySelectorAll(selecteur)];

/** Crée un élément. Le texte passe par textContent : jamais interprété comme du HTML. */
export function el(nom, attributs = {}, ...enfants) {
  const e = document.createElement(nom);
  for (const [cle, valeur] of Object.entries(attributs)) {
    if (valeur === false || valeur === null || valeur === undefined) continue;
    if (cle.startsWith('on')) e.addEventListener(cle.slice(2), valeur);
    else if (cle === 'texte') e.textContent = valeur;
    else if (cle === 'classe') e.className = valeur;
    else e.setAttribute(cle, valeur === true ? '' : valeur);
  }
  e.append(...enfants.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

/** accorder(2, 'photo(s) reçue(s)') donne « 2 photos reçues ». */
export const accorder = (nombre, texte) => `${nombre} ${texte.replaceAll('(s)', nombre > 1 ? 's' : '')}`;

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** iPad ou iPhone. L'iPad se présente comme un Mac, mais un Mac annonce 0 point de contact (l'iPad simulé par Edge, un seul). */
export const IPAD = navigator.maxTouchPoints > 0 && /iPad|iPhone|Macintosh/.test(navigator.userAgent);

/** Bascule le plein écran. Rend faux s'il ne s'ouvre pas, même quand le navigateur ne répond rien. */
export async function basculerPleinEcran() {
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
    return true;
  }
  document.documentElement.requestFullscreen?.().catch(() => {});
  await pause(800);
  if (!document.fullscreenElement) return false;
  navigator.keyboard?.lock?.(['Escape']).catch(() => {});
  return true;
}

export const LOGOS = { amlearn: 'img/logo_amlearn.svg', apja: 'img/logo_apja.png', fete: 'img/logo_fete.svg' };
// Le logo du thème « fête » reste à l'écran : sur une photo privée, il rétrécirait le nom de l'événement.
export const LOGOS_CADRE = { ...LOGOS, fete: '' };
/** Versions pour un fond sombre (légende du cadre « Sobre », modèle foncé). Sans version : plaque blanche. */
export const LOGOS_CLAIRS = { amlearn: 'img/logo_amlearn_blanc.svg' };

const SVG = 'http://www.w3.org/2000/svg';
/** Icône du jeu commun (img/icones.svg). Décorative : le texte voisin dit toujours la même chose. */
export function icone(nom) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icone');
  svg.setAttribute('aria-hidden', 'true');
  const forme = document.createElementNS(SVG, 'use');
  forme.setAttribute('href', `img/icones.svg#${nom}`);
  svg.append(forme);
  return svg;
}

/** Écrit le nom de l'événement. La feuille de style tire de ces deux nombres la plus grande taille qui ne coupe aucun mot. */
export function ecrireNom(element, nom) {
  element.textContent = nom;
  element.style.setProperty('--signes', Math.max(nom.length, 1));
  element.style.setProperty('--mot', Math.max(...nom.split(/[\s-]+/).map((mot) => mot.length), 1));
}

/** Logo de l'événement : undefined pour celui du thème, null pour aucun, sinon { src, nom, fond, sombre }. */
export function logoChoisi({ logo_mode: mode, logo }) {
  if (mode === 'aucun') return null;
  if (mode !== 'importe' || !logo?.chemin) return undefined;
  return { ...logo, src: urlPublique('cadres', logo.chemin), nom: logo.nom || '' };
}

/** @param {object|null} [choisi] voir logoChoisi : le logo ne dépend pas forcément du thème */
export function appliquerTheme(theme, logo, choisi) {
  const nom = LOGOS[theme] === undefined ? 'amlearn' : theme;
  document.documentElement.dataset.theme = nom;
  const couleur = getComputedStyle(document.documentElement).getPropertyValue('--fond').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', couleur);
  if (logo) {
    const montre = choisi === undefined
      ? { src: LOGOS[nom], nom: nom === 'apja' ? 'Province de Hainaut et APJA' : nom === 'fete' ? 'Photobooth' : 'AMlearn' }
      : choisi;
    logo.hidden = !montre;
    logo.classList.toggle('logo-importe', Boolean(choisi));
    logo.classList.toggle('sur-blanc', Boolean(choisi) && plaqueBlanche(choisi, couleur));
    if (montre) {
      // Le diaporama repasse ici toutes les 5 secondes : ne pas recharger la même image.
      if (logo.getAttribute('src') !== montre.src) logo.src = montre.src;
      logo.alt = montre.nom;
    }
  }
}

/** Adresse d'une page du site, pour les liens et les codes QR. */
export function adresseDuSite(page) {
  const racine = CONFIG.urlSite ? CONFIG.urlSite.replace(/\/*$/, '/') : new URL('./', location.href).href;
  return new URL(page, racine).href;
}

/** Dessine un code QR (bibliothèque locale lib/qrcode.js, fonctionne sans internet). */
export function dessinerQR(conteneur, texte) {
  const code = window.qrcode(0, 'M');
  code.addData(texte);
  code.make();
  // Le SVG est fabriqué par la bibliothèque à partir de carrés : aucun texte n'y est recopié.
  conteneur.innerHTML = code.createSvgTag({ cellSize: 8, margin: 32, scalable: true });
  conteneur.dataset.texte = texte;
}

export function telecharger(blob, nom) {
  const url = URL.createObjectURL(blob);
  const lien = el('a', { href: url, download: nom });
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Bouton à deux temps : évite les fenêtres de confirmation du navigateur. */
export function confirmerDeuxFois(bouton, action, question = 'Confirmer\u00A0?') {
  let minuterie = null;
  let contenu = [];
  const nom = bouton.getAttribute('aria-label'); // bouton qui ne montre qu'une icône
  const revenir = () => {
    clearTimeout(minuterie);
    minuterie = null;
    bouton.replaceChildren(...contenu);
    if (nom) bouton.setAttribute('aria-label', nom);
    bouton.classList.remove('a-confirmer');
  };
  bouton.addEventListener('click', async () => {
    if (!minuterie) {
      contenu = [...bouton.childNodes];
      bouton.replaceChildren(question);
      if (nom) bouton.setAttribute('aria-label', question);
      bouton.classList.add('a-confirmer');
      minuterie = setTimeout(revenir, 4000);
      return;
    }
    revenir();
    await action();
  });
}

export function enregistrerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Mode hors ligne indisponible', e));
  }
}
