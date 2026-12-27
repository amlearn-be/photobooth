// Montage : place les images dans un cadre, avec le nom et la date de l'événement.
// « bande » désigne les 4 poses, disposées en grille 2 × 2.
import { estSombre, plaqueBlanche } from './logo.js';
import { couleurDominante, trouverFilet, lisible } from './modele.js';

export const TAILLES = { photo: [1600, 1200], bande: [1600, 1200] };

// Zone des photos dans une image de 1600 × 1200 ; « ecart » sépare les poses de la grille.
const ZONES = {
  classique: { x: 60, y: 60, w: 1480, h: 920, ecart: 44 },
  confettis: { x: 90, y: 90, w: 1420, h: 890, ecart: 56 },
  sobre: { x: 0, y: 0, w: 1600, h: 1200, ecart: 8 },
};

/** La même pour tous les modèles importés : un modèle sert à la photo et aux 4 poses. */
export const ZONE_MODELE = { x: 80, y: 80, w: 1440, h: 900, ecart: 20 };

/** Emplacements des images pour un format et un cadre. */
export function zones(format, cadre, avecModele = false) {
  let z = avecModele ? ZONE_MODELE : ZONES[cadre] || ZONES.classique;
  if (format === 'bande') {
    // La légende du cadre « Sobre » passe sous la grille, pour ne cacher aucun visage.
    if (!avecModele && cadre === 'sobre') z = { ...z, h: 1030 };
    const l = (z.w - z.ecart) / 2;
    const h = (z.h - z.ecart) / 2;
    return [0, 1, 2, 3].map((i) => ({ x: z.x + (i % 2) * (l + z.ecart), y: z.y + Math.floor(i / 2) * (h + z.ecart), w: l, h }));
  }
  return [{ x: z.x, y: z.y, w: z.w, h: z.h }];
}

/** Couleurs du thème, lues dans les variables CSS de l'élément donné. */
export function couleursDe(element = document.documentElement) {
  const style = getComputedStyle(element);
  const v = (nom) => style.getPropertyValue(nom).trim();
  const liste = (nom) => v(nom).split(',').map((c) => c.trim()).filter(Boolean);
  return {
    fond: v('--cadre-fond'),
    texte: v('--cadre-texte'),
    texte2: v('--cadre-texte-2'),
    accent: v('--cadre-accent'),
    nuit: v('--cadre-nuit'),
    confettis: liste('--cadre-confettis'),
    decors: liste('--cadre-decors'),
    habits: liste('--cadre-habits'),
    police: v('--police-titre') || 'system-ui, sans-serif',
  };
}

const rgb = (c) => `rgb(${c.join(', ')})`;
const hexa = (c) => `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
const composantes = (couleur) => [1, 3, 5].map((i) => Number.parseInt(couleur.slice(i, i + 2), 16));

// ---------------------------------------------------------------- modèles importés

const lectures = new WeakMap(); // un modèle n'est lu qu'une fois
/** Couleur dominante, couleur du bas (où va la légende) et filet de la fenêtre. */
function lireModele(image) {
  if (!lectures.has(image)) {
    const [L, H] = TAILLES.bande;
    const toile = document.createElement('canvas');
    toile.width = L;
    toile.height = H;
    const g = toile.getContext('2d', { willReadFrequently: true });
    couvrir(g, image, { x: 0, y: 0, w: L, h: H });
    const { data } = g.getImageData(0, 0, L, H);
    const fond = couleurDominante(data, 37);
    const bas = couleurDominante(g.getImageData(450, 1000, 700, 180).data, 7) || fond;
    lectures.set(image, { fond, bas, filet: fond && trouverFilet(data, L, ZONE_MODELE, fond) });
  }
  return lectures.get(image);
}

/**
 * Le modèle porte un seul filet, autour de sa grande fenêtre. En 4 poses, chaque photo reçoit le sien :
 * on ouvre le grand filet au bout des séparations, puis on trace les côtés intérieurs.
 */
function filetsDesPoses(g, [a, b, c], { filet, fond }) {
  const { epaisseur: e, x0, y0, x1, y1 } = filet;
  const [gauche, droite, haut, bas] = [a.x + a.w, b.x, a.y + a.h, c.y];
  const passage = [gauche + e, haut + e, droite - gauche - 2 * e, bas - haut - 2 * e];
  g.fillStyle = rgb(fond);
  for (const y of [y0 - e - 2, y1 - 2]) g.fillRect(passage[0], y, passage[2], e + 4);
  for (const x of [x0 - e - 2, x1 - 2]) g.fillRect(x, passage[1], e + 4, passage[3]);
  g.fillStyle = rgb(filet.couleur);
  for (const x of [gauche, droite - e]) {
    g.fillRect(x, y0 - e, e, haut + 2 * e - y0);
    g.fillRect(x, bas - e, e, y1 + 2 * e - bas);
  }
  for (const y of [haut, bas - e]) {
    g.fillRect(x0 - e, y, gauche + 2 * e - x0, e);
    g.fillRect(droite - e, y, x1 + 2 * e - droite, e);
  }
}

// ---------------------------------------------------------------- images, textes et logos

function couvrir(g, source, z, rayon = 0) {
  const sl = source.videoWidth || source.width;
  const sh = source.videoHeight || source.height;
  const k = Math.max(z.w / sl, z.h / sh);
  const l = z.w / k;
  const h = z.h / k;
  g.save();
  g.beginPath();
  g.roundRect(z.x, z.y, z.w, z.h, rayon);
  g.clip();
  g.imageSmoothingQuality = 'high'; // une webcam de 1280 points est agrandie : le lissage simple se voit
  g.drawImage(source, (sl - l) / 2, (sh - h) / 2, l, h, z.x, z.y, z.w, z.h);
  g.restore();
}

/** Coupe un texte trop large, en dernier recours. */
function couper(g, texte, largeurMax) {
  let visible = texte;
  while (visible.length > 3 && g.measureText(visible).width > largeurMax) visible = `${visible.slice(0, -2).trimEnd()}…`;
  return visible;
}

/**
 * Nom de l'événement et ligne du dessous, mesurés pour tenir dans la largeur.
 * Un nom long rétrécit un peu, puis passe sur deux lignes équilibrées : sur un souvenir, il ne doit pas être coupé.
 */
function preparerTexte(g, { titre, sous, largeurMax, taille, police }) {
  const regler = (t, poids) => { g.font = `${poids} ${t}px ${police}`; g.letterSpacing = poids === 700 ? `${(-t * 0.012).toFixed(2)}px` : '0px'; };
  const large = (texte) => g.measureText(texte).width;
  const vise = largeurMax * 0.985; // réduit pile à la largeur, un nom dépasserait d'un arrondi et serait coupé
  regler(taille, 700);
  let t = taille * Math.min(1, vise / Math.max(1, large(titre)));
  let lignes = [titre];
  if (t < taille * 0.7) {
    const mots = titre.split(' ');
    const coupes = mots.slice(1).map((_, i) => [mots.slice(0, i + 1).join(' '), mots.slice(i + 1).join(' ')]);
    const plusLarge = (c) => Math.max(...c.map(large));
    if (coupes.length) lignes = coupes.reduce((a, b) => (plusLarge(b) < plusLarge(a) ? b : a));
    t = Math.min(taille * 0.7, taille * (vise / plusLarge(lignes)));
  }
  t = Math.max(t, taille * 0.45);
  regler(t, 700);
  lignes = lignes.map((ligne) => couper(g, ligne, largeurMax));
  const largeurs = lignes.map(large);
  const t2 = taille * (lignes.length > 1 ? 0.42 : 0.5);
  regler(t2, 400);
  const dessous = sous ? couper(g, sous, largeurMax) : '';
  if (dessous) largeurs.push(large(dessous));
  const pas = t * 1.12;
  const hauteur = t * 0.72 + (lignes.length - 1) * pas + (dessous ? t2 * 1.62 : 0);
  return {
    largeur: Math.max(...largeurs),
    /** Le bloc entier est centré en hauteur sur « milieu ». */
    ecrire(x, milieu, { couleur, couleurSous, centre = false }) {
      g.textAlign = centre ? 'center' : 'left';
      g.textBaseline = 'alphabetic';
      const depart = milieu - hauteur / 2 + t * 0.72;
      regler(t, 700);
      g.fillStyle = couleur;
      lignes.forEach((ligne, i) => g.fillText(ligne, x, depart + i * pas));
      if (!dessous) return;
      regler(t2, 400);
      g.fillStyle = couleurSous;
      g.fillText(dessous, x, depart + (lignes.length - 1) * pas + t2 * 1.62);
    },
  };
}

/** Taille du logo dans la place prévue : un logo très large est réduit pour laisser vivre le nom. */
function mesurerLogo(logo, hauteurMax, largeurMax) {
  if (!logo?.width || !logo.height) return { largeur: 0, hauteur: 0 };
  const echelle = Math.min(hauteurMax / logo.height, largeurMax / logo.width);
  return { largeur: logo.width * echelle, hauteur: logo.height * echelle };
}

/** Version du logo qui se lit sur cette couleur (#RRGGBB), avec une plaque blanche s'il le faut. */
function logoSur(couleur, { logo, logoClair, logoImporte }) {
  if (!logo) return { image: null, plaque: false };
  if (logoImporte) return { image: logo, plaque: plaqueBlanche(logoImporte, couleur) };
  if (!estSombre(couleur)) return { image: logo, plaque: false };
  return logoClair ? { image: logoClair, plaque: false } : { image: logo, plaque: true };
}

/** Dessine le logo, son centre à la hauteur « milieu ». */
function poserLogo(g, { image, plaque }, x, milieu, { largeur, hauteur }) {
  const y = milieu - hauteur / 2;
  if (plaque) {
    const marge = Math.max(12, hauteur * 0.12);
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.roundRect(x - marge, y - marge, largeur + marge * 2, hauteur + marge * 2, 10);
    g.fill();
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, x, y, largeur, hauteur);
}

/** Légende d'un cadre fourni : texte à gauche, logo à droite. Rend la place prise par chacun. */
function legende(g, { gauche, droite, milieu, couleur, couleurs: c, titre, sous, choixLogo, taille = 68, dessinerAvant }) {
  const place = mesurerLogo(choixLogo.image, 116, 340);
  const marge = choixLogo.plaque ? 14 : 0;
  const texte = preparerTexte(g, { titre, sous, largeurMax: droite - gauche - (place.largeur ? place.largeur + 60 : 0), taille, police: c.police });
  dessinerAvant?.([
    { x: gauche, y: milieu - 92, w: texte.largeur, h: 184 },
    ...(place.largeur ? [{ x: droite - place.largeur, y: milieu - place.hauteur / 2, w: place.largeur, h: place.hauteur }] : []),
  ]);
  texte.ecrire(gauche, milieu, couleur);
  if (place.largeur) poserLogo(g, choixLogo, droite - place.largeur - marge, milieu, place);
}

/**
 * Légende d'un modèle importé : logo, nom, date et sous-titre au milieu de la bande du bas.
 * Elle a la couleur du décor à cet endroit et des bords fondus : le texte reste lisible sur tout modèle,
 * et paraît imprimé avec lui plutôt que collé dessus.
 */
function etiquette(g, L, H, { titre, sous, couleurs: c, fond, filet, ...logos }) {
  const choix = logoSur(hexa(fond), logos);
  const haut = ZONE_MODELE.y + ZONE_MODELE.h + 6;
  const milieu = haut + (H - haut) / 2;
  const image = mesurerLogo(choix.image, 112, 320);
  const place = image.largeur ? image.largeur + (choix.plaque ? 92 : 76) : 0;
  const texte = preparerTexte(g, { titre, sous, largeurMax: 1220 - place, taille: 60, police: c.police });
  const largeur = place + texte.largeur;
  const x = (L - largeur) / 2;

  g.save();
  g.beginPath();
  g.rect(0, haut, L, H - haut);
  g.clip();
  // L'ombre d'un rectangle placé hors de l'image donne un aplat aux bords fondus, sur tous les navigateurs.
  g.shadowColor = rgb(fond);
  g.shadowBlur = 56;
  g.shadowOffsetX = 4000;
  g.fillRect(x - 58 - 4000, haut - 80, largeur + 116, H - haut + 160);
  g.restore();

  const couleur = lisible(fond, [composantes(c.texte), [255, 255, 255], [20, 24, 31]]);
  const couleurSous = filet && lisible(fond, [filet.couleur, couleur]);
  if (image.largeur) {
    poserLogo(g, choix, x + (choix.plaque ? 14 : 0), milieu, image);
    g.fillStyle = rgb(couleur);
    g.globalAlpha = 0.28;
    g.fillRect(x + place - 38, milieu - 46, 2, 92);
    g.globalAlpha = 1;
  }
  texte.ecrire(image.largeur ? x + place : L / 2, milieu, { couleur: rgb(couleur), couleurSous: rgb(couleurSous || couleur), centre: !image.largeur });
}

// ---------------------------------------------------------------- cadres fournis

// Suite pseudo-aléatoire fixe : les confettis sont à la même place sur chaque photo.
function suite(graine) {
  let a = graine;
  return () => {
    a = (a * 48271) % 2147483647;
    return a / 2147483647;
  };
}

/** Un confetti de papier : la moitié repliée est plus sombre. */
function confetti(g, forme, t) {
  g.beginPath();
  if (forme === 0) { g.arc(0, 0, t * 0.42, 0, Math.PI * 2); g.fill(); return; }
  if (forme === 1) {
    g.lineWidth = t * 0.26;
    g.lineCap = 'round';
    g.moveTo(-t * 1.5, 0);
    for (const i of [0, 1, 2]) g.quadraticCurveTo(-t * 1.5 + (i + 0.5) * t, (i % 2 ? 1 : -1) * t * 0.95, -t * 1.5 + (i + 1) * t, 0);
    g.stroke();
    return;
  }
  const l = forme === 2 ? t * 1.7 : t;
  g.rect(-l / 2, -t * 0.32, l, t * 0.64);
  g.fill();
  g.fillStyle = 'rgba(0, 0, 0, .16)';
  g.beginPath();
  g.moveTo(l * 0.1, -t * 0.32);
  g.lineTo(l / 2, -t * 0.32);
  g.lineTo(l / 2, t * 0.32);
  g.lineTo(-l * 0.12, t * 0.32);
  g.fill();
}

/** Pluie de confettis, plus dense en haut et dans les coins. Rien sous les textes, le logo ni les photos. */
function confettis(g, L, H, reserves, teintes) {
  const hasard = suite(1789);
  const poses = [];
  const libre = (x, y, t) => reserves.every((z) => x < z.x - t || x > z.x + z.w + t || y < z.y - t || y > z.y + z.h + t)
    && poses.every((p) => Math.hypot(p.x - x, p.y - y) > p.t + t);
  for (let i = 1; i <= 900; i++) {
    // Suite R2 : régulière, sans paquet ni trou.
    const x = ((0.5 + i * 0.7548776662) % 1) * L;
    const y = ((0.5 + i * 0.569840291) % 1) * H;
    const [tirage, angle, grandeur, sorte] = [hasard(), hasard() * Math.PI * 2, hasard(), hasard()];
    const coin = Math.abs(x / L - 0.5) * 2;
    if (tirage > 0.3 + 0.5 * (1 - y / H) + 0.25 * coin ** 3) continue;
    const t = 15 + grandeur * 13;
    if (!libre(x, y, t * 0.9)) continue;
    poses.push({ x, y, t: sorte > 0.2 && sorte < 0.32 ? t * 1.5 : t * 0.9 });
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = teintes[i % teintes.length];
    g.strokeStyle = g.fillStyle;
    confetti(g, sorte < 0.2 ? 0 : sorte < 0.32 ? 1 : sorte < 0.72 ? 2 : 3, t);
    g.restore();
  }
}

const agrandir = (z, d) => ({ x: z.x - d, y: z.y - d, w: z.w + 2 * d, h: z.h + 2 * d });

/**
 * @param {string} format photo ou bande (4 poses)
 * @param {Array} sources images saisies (4 pour les 4 poses, 1 sinon)
 * @param {object} options { cadre, modele: { type, image, texte } | null, titre, sousTitre, date, couleurs, logo, logoClair, logoImporte }
 *   logo : l'image à dessiner ; logoClair : sa version pour un fond sombre, s'il y en a une ;
 *   logoImporte : ses réglages s'il vient de l'organisateur, null si c'est celui du thème
 */
export function composer(format, sources, options, toile = document.createElement('canvas')) {
  const [L, H] = TAILLES[format];
  const { cadre = 'classique', titre = '', sousTitre = '', date = '', couleurs: c, modele = null } = options;
  const logos = { logo: options.logo || null, logoClair: options.logoClair || null, logoImporte: options.logoImporte || null };
  const sous = [date, sousTitre].filter(Boolean).join('  ·  ');
  toile.width = L;
  toile.height = H;
  const g = toile.getContext('2d');
  const trous = zones(format, cadre, Boolean(modele));
  const placer = (rayon = 0) => trous.forEach((z, i) => couvrir(g, sources[i] || sources[0], z, rayon));
  const remplir = (couleur) => { g.fillStyle = couleur; g.fillRect(0, 0, L, H); };

  // Modèle importé : derrière les photos, ou devant elles (fenêtre transparente).
  // Ses proportions sont respectées (recadré s'il le faut). S'il contient déjà son texte, pas de légende.
  if (modele) {
    const plein = { x: 0, y: 0, w: L, h: H };
    const lu = lireModele(modele.image);
    // Entre les 4 poses, et là où la fenêtre dépasse les photos : la couleur du modèle, pas un blanc étranger au décor.
    remplir(modele.type === 'dessus' && lu.fond ? rgb(lu.fond) : c.fond);
    if (modele.type === 'fond') couvrir(g, modele.image, plein);
    placer();
    if (modele.type === 'dessus') {
      couvrir(g, modele.image, plein);
      if (format === 'bande' && lu.filet) filetsDesPoses(g, trous, lu);
    }
    if (modele.texte) etiquette(g, L, H, { titre, sous, couleurs: c, fond: lu.bas || composantes(c.fond), filet: lu.filet, ...logos });
    return toile;
  }

  const basImages = Math.max(...trous.map((z) => z.y + z.h));
  const commun = { couleurs: c, titre, sous };

  if (cadre === 'sobre') {
    // Sobre : la photo occupe tout, la légende se lit sur un dégradé sombre.
    remplir(c.nuit);
    placer();
    if (format === 'photo') {
      const ombre = g.createLinearGradient(0, H - 430, 0, H);
      for (const [arret, force] of [[0, 0], [0.35, 0.16], [0.65, 0.5], [1, 0.82]]) ombre.addColorStop(arret, `rgba(8, 14, 22, ${force})`);
      g.fillStyle = ombre;
      g.fillRect(0, H - 430, L, 430);
    }
    legende(g, { ...commun, gauche: 60, droite: L - 60, milieu: format === 'photo' ? H - 104 : basImages + (H - basImages) / 2, taille: format === 'photo' ? 70 : 60, couleur: { couleur: '#FFFFFF', couleurSous: '#E8ECF2' }, choixLogo: logoSur('#0A1018', logos) });
    return toile;
  }

  remplir(c.fond);
  const couleur = { couleur: c.texte, couleurSous: c.texte2 };
  const gauche = trous[0].x;
  const droite = Math.max(...trous.map((z) => z.x + z.w));

  if (cadre === 'confettis') {
    const bord = 14;
    legende(g, {
      ...commun, gauche, droite, milieu: basImages + bord + (H - basImages - bord) / 2, couleur, choixLogo: logoSur(c.fond, logos),
      // Rien entre les 4 poses non plus : un confetti coupé y ferait tache.
      dessinerAvant: (places) => confettis(g, L, H, [agrandir({ x: gauche, y: trous[0].y, w: droite - gauche, h: basImages - trous[0].y }, bord - 4), ...places.map((z) => agrandir(z, 22))], c.confettis),
    });
    g.save();
    g.shadowColor = 'rgba(15, 25, 40, .26)';
    g.shadowBlur = 26;
    g.shadowOffsetY = 9;
    g.fillStyle = '#FFFFFF';
    trous.map((z) => agrandir(z, bord)).forEach((z) => g.fillRect(z.x, z.y, z.w, z.h));
    g.restore();
    placer();
    return toile;
  }

  // Classique : papier clair, un filet de couleur autour de chaque photo.
  placer();
  g.strokeStyle = c.accent;
  g.lineWidth = 3;
  trous.map((z) => agrandir(z, 11.5)).forEach((z) => g.strokeRect(z.x, z.y, z.w, z.h));
  legende(g, { ...commun, gauche: gauche - 13, droite: droite + 13, milieu: basImages + 13 + (H - basImages - 13) / 2, couleur, choixLogo: logoSur(c.fond, logos) });
  return toile;
}

// ---------------------------------------------------------------- personnages des aperçus

// Visage, ombre du cou. Les habits et les décors prennent les couleurs du thème.
const PEAUX = [['#F3CDB0', '#DDAE8C'], ['#8C5A3C', '#6E432B'], ['#D8A27C', '#BC8560'], ['#5E3B29', '#472B1D'], ['#EBBE9B', '#D09E79']];
// Une personne : x, y, taille, habit (rang dans le thème), peau, cheveux, coiffure, inclinaison, détail.
const SCENES = [
  [[800, 335, 122, 0, 1, '#1E1613', 'boucles', 0.07, 'rire'], [455, 305, 138, 2, 0, '#5A3524', 'long', -0.06]],
  [[765, 300, 128, 1, 2, '#2B1D17', 'court', -0.08, 'barbe'], [430, 335, 130, 4, 1, '#1E1613', 'boucles', 0.1, 'lunettes']],
  [[600, 275, 112, 0, 3, '#17110E', 'court', 0, 'rire'], [325, 350, 120, 2, 4, '#B0713C', 'carre', -0.08], [878, 350, 120, 1, 0, '#7A2F22', 'chignon', 0.1]],
  [[775, 340, 128, 2, 4, '#B0713C', 'carre', 0.12, 'rire'], [440, 310, 134, 4, 3, '#17110E', 'chignon', -0.1]],
];

/** Personnages dessinés qui remplacent les invités dans les aperçus, dans les couleurs du thème. */
export function silhouettes(c) {
  return SCENES.map((personnes, i) => {
    const toile = document.createElement('canvas');
    toile.width = 1200;
    toile.height = 760;
    const g = toile.getContext('2d');
    // Fond de studio : la lumière vient du centre.
    const lumiere = g.createRadialGradient(600, 330, 60, 600, 380, 820);
    lumiere.addColorStop(0, c.decors[i * 2]);
    lumiere.addColorStop(1, c.decors[i * 2 + 1]);
    g.fillStyle = lumiere;
    g.fillRect(0, 0, 1200, 760);
    for (const personne of personnes) personnage(g, personne, c.habits);
    return toile;
  });
}

function personnage(g, [x, y, r, habit, teint, cheveux, coiffure, angle, detail], habits) {
  const [peau, ombre] = PEAUX[teint];
  const trait = '#2A1B14';
  g.save();
  g.translate(x, y);
  g.scale(r, r); // tout se mesure ensuite en « tailles de tête »
  const forme = (couleur, tracer) => { g.fillStyle = couleur; g.beginPath(); tracer(); g.fill(); };
  const tour = Math.PI * 2;

  forme(habits[habit], () => {
    g.moveTo(-1.95, 4.2);
    g.bezierCurveTo(-1.95, 2.2, -1.6, 1.72, -0.95, 1.5);
    g.quadraticCurveTo(-0.5, 1.36, -0.36, 1.16);
    g.lineTo(0.36, 1.16);
    g.quadraticCurveTo(0.5, 1.36, 0.95, 1.5);
    g.bezierCurveTo(1.6, 1.72, 1.95, 2.2, 1.95, 4.2);
  });
  forme(ombre, () => {
    g.moveTo(-0.33, 0.55);
    g.lineTo(0.33, 0.55);
    g.lineTo(0.35, 1.22);
    g.quadraticCurveTo(0, 1.86, -0.35, 1.22);
  });

  g.rotate(angle);
  // Cheveux derrière la tête.
  if (coiffure === 'long') forme(cheveux, () => { g.moveTo(-0.96, 1.5); g.bezierCurveTo(-1.24, 0.2, -1.12, -1.42, 0, -1.42); g.bezierCurveTo(1.12, -1.42, 1.24, 0.2, 0.96, 1.5); g.quadraticCurveTo(0.5, 1.25, 0, 0.9); g.quadraticCurveTo(-0.5, 1.25, -0.96, 1.5); });
  if (coiffure === 'carre') forme(cheveux, () => { g.moveTo(-0.98, 0.66); g.bezierCurveTo(-1.14, -0.3, -1.1, -1.4, 0, -1.4); g.bezierCurveTo(1.1, -1.4, 1.14, -0.3, 0.98, 0.66); g.quadraticCurveTo(0, 0.95, -0.98, 0.66); });
  if (coiffure === 'chignon') forme(cheveux, () => g.arc(0, -1.22, 0.36, 0, tour));
  if (coiffure === 'boucles') for (let i = 0; i < 11; i++) forme(cheveux, () => { const a = Math.PI * (0.92 + i * 0.116); g.arc(Math.cos(a) * 0.82, Math.sin(a) * 0.82 - 0.06, 0.36, 0, tour); });

  if (!['long', 'carre'].includes(coiffure)) for (const cote of [-1, 1]) forme(peau, () => g.ellipse(cote * 0.75, 0.1, 0.13, 0.19, 0, 0, tour));
  forme(peau, () => g.ellipse(0, 0, 0.75, 0.93, 0, 0, tour));

  // Cheveux devant.
  if (coiffure === 'long') forme(cheveux, () => { g.moveTo(-0.86, 0.4); g.bezierCurveTo(-1.06, -1.5, 1.06, -1.5, 0.86, 0.4); g.bezierCurveTo(0.78, -0.25, 0.42, -0.5, 0.14, -0.6); g.bezierCurveTo(-0.2, -0.4, -0.7, -0.3, -0.86, 0.4); });
  if (coiffure === 'carre') forme(cheveux, () => { g.moveTo(-0.88, 0.24); g.bezierCurveTo(-1.02, -1.5, 1.02, -1.5, 0.88, 0.24); g.lineTo(0.7, -0.26); g.quadraticCurveTo(0, -0.36, -0.7, -0.26); });
  if (coiffure === 'court') forme(cheveux, () => { g.moveTo(-0.8, 0.02); g.bezierCurveTo(-1, -1.36, 1.06, -1.4, 0.8, 0.02); g.bezierCurveTo(0.74, -0.3, 0.66, -0.44, 0.5, -0.5); g.bezierCurveTo(0.1, -0.42, -0.3, -0.46, -0.56, -0.58); g.bezierCurveTo(-0.68, -0.42, -0.76, -0.24, -0.8, 0.02); });
  if (coiffure === 'chignon') forme(cheveux, () => { g.moveTo(-0.79, -0.02); g.bezierCurveTo(-0.92, -1.3, 0.92, -1.3, 0.79, -0.02); g.bezierCurveTo(0.6, -0.62, -0.6, -0.62, -0.79, -0.02); });
  if (coiffure === 'boucles') for (let i = 0; i < 6; i++) forme(cheveux, () => g.arc(-0.55 + i * 0.22, -0.68, 0.24, 0, tour));
  if (detail === 'barbe') forme(cheveux, () => { g.moveTo(-0.76, 0.02); g.bezierCurveTo(-0.76, 1.24, 0.76, 1.24, 0.76, 0.02); g.bezierCurveTo(0.62, 0.42, 0.5, 0.42, 0.34, 0.34); g.quadraticCurveTo(0, 0.2, -0.34, 0.34); g.bezierCurveTo(-0.5, 0.42, -0.62, 0.42, -0.76, 0.02); });

  g.strokeStyle = trait;
  g.lineCap = 'round';
  g.lineWidth = 0.055;
  const arc = (...a) => { g.beginPath(); g.arc(...a); g.stroke(); };
  for (const cote of [-1, 1]) arc(cote * 0.3, 0.06, 0.11, Math.PI * 1.1, Math.PI * 1.9);
  if (detail === 'rire') forme('#FFFFFF', () => { g.moveTo(-0.27, 0.38); g.quadraticCurveTo(0, 0.82, 0.27, 0.38); });
  else {
    if (detail === 'barbe') g.strokeStyle = '#FFFFFF';
    arc(0, 0.28, 0.24, Math.PI * 0.18, Math.PI * 0.82);
  }
  if (detail === 'lunettes') {
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 0.07;
    for (const cote of [-1, 1]) arc(cote * 0.32, 0.04, 0.23, 0, tour);
    g.beginPath(); g.moveTo(-0.09, 0.04); g.lineTo(0.09, 0.04); g.stroke();
  }
  g.restore();
}

const POIDS_MAX = 1.9 * 1048576; // le serveur refuse au-delà de 2 Mo

export async function enJpeg(toile) {
  let blob;
  for (const qualite of [0.86, 0.75, 0.6]) {
    blob = await new Promise((r) => toile.toBlob(r, 'image/jpeg', qualite));
    if (!blob) throw new Error('image impossible');
    if (blob.size <= POIDS_MAX) break;
  }
  return blob;
}
