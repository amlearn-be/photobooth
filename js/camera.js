// Webcam : démarrage, choix de l'appareil, capture d'une image.
import { t } from './langues.js';

const PATIENCE = 20000; // au-delà, la caméra est déclarée muette

let flux = null;
let ecran = null; // balise video qui montre le flux
let numero = 0;   // change à chaque arrêt : un flux arrivé trop tard est éteint

/** Demande la caméra, sans attendre indéfiniment une réponse. */
async function obtenir(contraintes) {
  const mien = numero;
  let limite;
  const demande = (async () => navigator.mediaDevices.getUserMedia(contraintes))();
  demande.then((f) => { if (mien !== numero) f.getTracks().forEach((piste) => piste.stop()); }, () => {});
  try {
    const recu = await Promise.race([demande, new Promise((_, ko) => {
      limite = setTimeout(() => ko(new DOMException('Caméra muette', 'NotReadableError')), PATIENCE);
    })]);
    if (mien !== numero) throw new DOMException('Démarrage annulé', 'AbortError');
    return recu;
  } catch (e) {
    if (mien === numero) numero++;
    throw e;
  } finally {
    clearTimeout(limite);
  }
}

export async function demarrer(video, appareil) {
  arreter();
  const contraintes = {
    audio: false,
    video: {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      ...(appareil ? { deviceId: { exact: appareil } } : { facingMode: 'user' }),
    },
  };
  try {
    flux = await obtenir(contraintes);
  } catch (e) {
    // La webcam choisie a été débranchée : on prend celle qui reste.
    if (appareil && ['OverconstrainedError', 'NotFoundError', 'NotReadableError'].includes(e.name)) return demarrer(video, '');
    throw e;
  }
  ecran = video;
  video.srcObject = flux;
  await video.play();
  for (let i = 0; i < 50 && !video.videoWidth; i++) await new Promise((r) => setTimeout(r, 100));
  if (!video.videoWidth) throw new DOMException('Aucune image reçue', 'NotReadableError');
}

export const active = () => Boolean(flux?.getVideoTracks().some((piste) => piste.readyState === 'live'));

export function arreter() {
  numero++;
  flux?.getTracks().forEach((piste) => piste.stop());
  flux = null;
  // Sinon la dernière image reste dans le viseur pour l'invité suivant.
  if (ecran) ecran.srcObject = null;
}

export async function lister() {
  const appareils = await navigator.mediaDevices.enumerateDevices();
  return appareils.filter((a) => a.kind === 'videoinput');
}

/** Copie l'image courante ; `largeur` la réduit, `miroir` la retourne. */
export function saisir(video, { miroir = false, largeur = 0 } = {}) {
  const k = largeur && video.videoWidth > largeur ? largeur / video.videoWidth : 1;
  const toile = document.createElement('canvas');
  toile.width = Math.round(video.videoWidth * k);
  toile.height = Math.round(video.videoHeight * k);
  const g = toile.getContext('2d');
  if (miroir) {
    g.translate(toile.width, 0);
    g.scale(-1, 1);
  }
  g.drawImage(video, 0, 0, toile.width, toile.height);
  return toile;
}

export function messageErreur(e) {
  if (!navigator.mediaDevices?.getUserMedia) return t('camera_absente_navigateur');
  if (e?.name === 'NotAllowedError') return t('camera_refusee');
  if (e?.name === 'NotFoundError') return t('camera_introuvable');
  if (e?.name === 'NotReadableError') return t('camera_muette');
  return t('camera_panne');
}
