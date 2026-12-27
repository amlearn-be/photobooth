// Logo importé : retirer son fond blanc et ses marges, décider s'il faut une plaque blanche derrière lui.
// Calculs sur des pixels (RGBA), sans dépendance au navigateur.

/** Choix de l'organisateur. */
export const FONDS_LOGO = { auto: 'Automatique', blanc: 'Toujours blanc', aucun: 'Aucun fond' };

const BLANC = 238; // un JPG n'a jamais un blanc parfait
const lineaire = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** Clarté perçue, de 0 (noir) à 1 (blanc). */
export const clarte = (r, v, b) => 0.2126 * lineaire(r) + 0.7152 * lineaire(v) + 0.0722 * lineaire(b);

/** @param {string} couleur au format #RRGGBB */
export function estSombre(couleur) {
  const n = Number.parseInt(String(couleur).trim().slice(1), 16);
  return Number.isFinite(n) && clarte(n >> 16, (n >> 8) & 255, n & 255) < 0.2;
}

/** Faut-il une plaque blanche sous ce logo, posé sur cette couleur ? */
export function plaqueBlanche(logo, couleur) {
  if (logo.fond === 'blanc') return true;
  if (logo.fond === 'aucun') return false;
  return estSombre(couleur) && logo.sombre !== false;
}

/**
 * Rend transparent le fond blanc relié aux bords. Les blancs entourés par le dessin restent.
 * @returns {boolean} faux, sans rien changer, si l'image n'a pas de fond blanc ou n'est que blanche
 */
export function retirerFondBlanc(data, l, h) {
  const blanc = (p) => data[p * 4 + 3] > 250 && Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) >= BLANC;
  if (![0, l - 1, (h - 1) * l, h * l - 1].every(blanc)) return false;

  const vide = new Uint8Array(l * h);
  const pile = new Int32Array(l * h);
  let haut = 0;
  let vides = 0;
  const voir = (p) => { if (!vide[p] && blanc(p)) { vide[p] = 1; vides++; pile[haut++] = p; } };
  for (let x = 0; x < l; x++) { voir(x); voir((h - 1) * l + x); }
  for (let y = 0; y < h; y++) { voir(y * l); voir(y * l + l - 1); }
  while (haut) {
    const p = pile[--haut];
    const x = p % l;
    if (x > 0) voir(p - 1);
    if (x < l - 1) voir(p + 1);
    if (p >= l) voir(p - l);
    if (p < l * (h - 1)) voir(p + l);
  }
  if (vides > l * h * 0.998) return false;

  // Au bord du dessin, le blanc est mêlé à la couleur : on le retire aussi, sinon il reste un liseré.
  const presDuVide = (x, y) => {
    for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) {
      for (let i = Math.max(0, x - 2); i <= Math.min(l - 1, x + 2); i++) if (vide[j * l + i]) return true;
    }
    return false;
  };
  for (let p = 0; p < l * h; p++) {
    const i = p * 4;
    if (vide[p]) { data[i + 3] = 0; continue; }
    const a = 255 - Math.min(data[i], data[i + 1], data[i + 2]);
    if (a === 255 || !presDuVide(p % l, Math.floor(p / l))) continue;
    for (let c = 0; c < 3; c++) data[i + c] = a ? Math.round(255 - ((255 - data[i + c]) * 255) / a) : 255;
    data[i + 3] = a;
  }
  return true;
}

/** Rectangle qui contient tout ce qui se voit, pour enlever les marges vides. */
export function cadrer(data, l, h) {
  let [gauche, haut, droite, bas] = [l, h, -1, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      if (data[(y * l + x) * 4 + 3] < 16) continue;
      if (x < gauche) gauche = x;
      if (x > droite) droite = x;
      if (y < haut) haut = y;
      bas = y;
    }
  }
  return droite < 0 ? { x: 0, y: 0, l, h } : { x: gauche, y: haut, l: droite - gauche + 1, h: bas - haut + 1 };
}

/**
 * clair : presque rien de foncé ni de coloré, le logo disparaît sur du blanc.
 * sombre : une partie du logo disparaît sur un fond sombre.
 */
export function analyser(data) {
  let pleins = 0;
  let visibles = 0;
  let fonces = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    pleins++;
    if (Math.min(data[i], data[i + 1], data[i + 2]) < 215) visibles++;
    if (clarte(data[i], data[i + 1], data[i + 2]) < 0.09) fonces++;
  }
  return { clair: visibles < pleins * 0.02, sombre: fonces > pleins * 0.04 };
}
