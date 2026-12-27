// Lecture d'un modèle importé : sa couleur dominante, le filet dessiné autour de sa fenêtre, un texte qui s'y lit.
// Calculs sur des pixels (RGBA), sans dépendance au navigateur.
import { clarte } from './logo.js';

/** Écart de clarté entre deux couleurs [r, v, b], de 1 à 21. Un texte se lit bien à partir de 4,5. */
export function contraste(a, b) {
  const [x, y] = [clarte(...a), clarte(...b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Première couleur qui se lit sur ce fond ; à défaut, la plus lisible de la liste. */
export function lisible(fond, couleurs) {
  return couleurs.find((c) => contraste(fond, c) >= 4.5) || couleurs.reduce((a, b) => (contraste(fond, b) > contraste(fond, a) ? b : a));
}

/** Couleur la plus présente [r, v, b], sans compter les pixels transparents. null s'il n'y en a pas. */
export function couleurDominante(data, pas = 1) {
  const groupes = new Map(); // teintes proches : 8 niveaux par couleur
  for (let i = 0; i < data.length; i += 4 * pas) {
    if (data[i + 3] < 200) continue;
    const cle = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5);
    let g = groupes.get(cle);
    if (!g) groupes.set(cle, g = [0, 0, 0, 0]);
    g[0]++;
    for (let c = 0; c < 3; c++) g[c + 1] += data[i + c];
  }
  const [n, ...sommes] = [...groupes.values()].reduce((a, b) => (b[0] > a[0] ? b : a), [0]);
  return n ? sommes.map((s) => Math.round(s / n)) : null;
}

const mediane = (valeurs) => [...valeurs].sort((a, b) => a - b)[Math.floor(valeurs.length / 2)];
const ecart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const DEDANS = 40; // on part de la fenêtre transparente, à cette distance de son bord attendu
const DEHORS = 16; // au-delà, la fenêtre ne suit pas la zone des photos
const EPAISSEUR_MAX = 10;

/**
 * Filet qui borde la fenêtre transparente : on part de l'intérieur et on regarde les premiers pixels du décor.
 * @param {object} zone place des photos { x, y, w, h }
 * @param {number[]} fond couleur dominante du modèle
 * @returns {object|null} { couleur, epaisseur, x0, y0, x1, y1 } (bords de la fenêtre), null s'il n'y a pas de filet net
 */
export function trouverFilet(data, largeur, zone, fond) {
  const lire = (x, y) => { const p = (y * largeur + x) * 4; return data.subarray(p, p + 4); };
  const cotes = [
    { bord: zone.x, sens: -1, long: [zone.y, zone.h], pixel: (n, l) => lire(n, l) },
    { bord: zone.y, sens: -1, long: [zone.x, zone.w], pixel: (n, l) => lire(l, n) },
    { bord: zone.x + zone.w - 1, sens: 1, long: [zone.y, zone.h], pixel: (n, l) => lire(n, l) },
    { bord: zone.y + zone.h - 1, sens: 1, long: [zone.x, zone.w], pixel: (n, l) => lire(l, n) },
  ];
  const epaisseurs = [];
  const couleurs = [];
  const bords = [];
  for (const { bord, sens, long, pixel } of cotes) {
    const trouves = [];
    for (let i = 1; i < 20; i++) {
      const l = Math.round(long[0] + (long[1] * i) / 20);
      let n = bord - sens * DEDANS;
      if (pixel(n, l)[3] > 20) continue;
      const fin = bord + sens * DEHORS;
      while (n !== fin && pixel(n, l)[3] < 235) n += sens;
      if (n === fin) continue;
      const suite = Array.from({ length: EPAISSEUR_MAX + 1 }, (_, k) => pixel(n + sens * k, l));
      const distances = suite.map((p) => ecart(p, fond));
      const pic = Math.max(...distances.slice(0, 4));
      const epaisseur = distances.findIndex((d) => d < pic * 0.4);
      if (pic < 50 || epaisseur < 1) continue; // même couleur que le décor, ou ornement qui touche la fenêtre
      trouves.push(n);
      epaisseurs.push(epaisseur);
      couleurs.push([...suite[distances.indexOf(pic)]]);
    }
    if (trouves.length < 6) return null;
    bords.push(mediane(trouves));
  }
  return {
    couleur: [0, 1, 2].map((c) => mediane(couleurs.map((p) => p[c]))),
    epaisseur: mediane(epaisseurs),
    x0: bords[0] + 1,
    y0: bords[1] + 1,
    x1: bords[2],
    y1: bords[3],
  };
}
