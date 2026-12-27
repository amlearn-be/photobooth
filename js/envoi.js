// Envoi vers Supabase, avec reprises. Une photo ne quitte l'appareil
// qu'après confirmation de sa réception par le serveur.
import * as api from './api.js';
import * as file from './file_attente.js';

const ATTENTE_MIN = 8000;
const ATTENTE_MAX = 60000;
const APRES_REFUS = 5 * 60000;

const observateurs = [];
let enCours = false;
let aRefaire = false;
let forcer = false;
let minuterie = null;
let attente = ATTENTE_MIN;
let joignable = null;
let derniereErreur = '';

export const surChangement = (fonction) => observateurs.push(fonction);

const aEnvoyer = (c) => !c.envoye || c.publication?.a_envoyer;

export async function etat() {
  const captures = await file.toutes();
  const restantes = captures.filter(aEnvoyer);
  return {
    enAttente: restantes.length,
    enErreur: restantes.filter((c) => c.erreur).length,
    joignable: navigator.onLine ? joignable : false,
    derniereErreur,
  };
}

async function signaler() {
  const e = await etat();
  observateurs.forEach((f) => f(e));
}

export function lancer() {
  window.addEventListener('online', () => synchroniser({ tout: true }));
  window.addEventListener('offline', signaler);
  synchroniser({ tout: true });
}

function planifier(delai) {
  clearTimeout(minuterie);
  minuterie = setTimeout(synchroniser, delai);
}

/** `tout` réessaie aussi les photos que le serveur avait refusées. */
export async function synchroniser({ tout = false } = {}) {
  forcer ||= tout;
  if (enCours) { aRefaire = true; return; }
  enCours = true;
  clearTimeout(minuterie);
  let panne = false;
  try {
    // Deux onglets de la même borne n'envoient pas en même temps.
    const travail = async () => { panne = await vider(); };
    if (navigator.locks) await navigator.locks.request('photobooth-envoi', travail);
    else await travail();
  } catch (e) {
    panne = true;
    derniereErreur = e.message;
    console.warn('Envoi interrompu', e);
  } finally {
    enCours = false;
    forcer = false;
    attente = panne ? Math.min(attente * 2, ATTENTE_MAX) : ATTENTE_MIN;
    planifier(attente);
    await signaler();
  }
}

async function vider() {
  const faites = new Set();
  for (;;) {
    if (aRefaire) { aRefaire = false; faites.clear(); }
    const captures = await file.toutes();
    // La photo de l'invité encore devant la borne passe d'abord.
    const suivante = captures
      .filter((c) => !faites.has(c.id) && (aEnvoyer(c) || c.termine))
      .filter((c) => forcer || !c.reessayer_apres || c.reessayer_apres < Date.now())
      .sort((a, b) => Number(a.termine) - Number(b.termine) || a.prise_le.localeCompare(b.prise_le))[0];
    if (!suivante) return false;
    faites.add(suivante.id);
    try {
      await traiter(suivante.id);
    } catch (e) {
      derniereErreur = e.message;
      if (!(e instanceof api.ErreurApi) || e.passagere) {
        if (!e.statut) joignable = false;
        return true;
      }
      await file.modifier(suivante.id, (c) => {
        c.erreur = e.message;
        c.reessayer_apres = Date.now() + APRES_REFUS;
      });
    }
    await signaler();
  }
}

async function traiter(id) {
  let c = await file.lire(id);
  if (!c) return;
  let contact = false;

  if (!c.envoye) {
    const reservation = await api.rpc('reserver_capture', {
      p_code: c.code, p_id: c.id, p_format: c.format, p_prise_le: c.prise_le, p_borne: c.borne,
    });
    if (!reservation.deja_recue) {
      await api.deposer('photos', reservation.fichier, c.blob);
      const arrivee = await api.rpc('confirmer_capture', { p_code: c.code, p_id: c.id });
      if (!arrivee) throw new api.ErreurApi('fichier non confirmé', 503);
    }
    contact = true;
    c = await file.modifier(id, (x) => {
      x.envoye = true;
      x.blob = null;
      delete x.erreur;
      delete x.reessayer_apres;
    });
    if (!c) return;
  }

  if (c.publication?.a_envoyer) {
    const envoyee = { ...c.publication };
    await api.rpc('regler_publication', { p_code: c.code, p_id: c.id, p_publier: envoyee.publier, p_accord_adulte: envoyee.accord });
    contact = true;
    c = await file.modifier(id, (x) => {
      // Si l'invité a changé d'avis pendant l'envoi, on renverra.
      if (x.publication.publier === envoyee.publier && x.publication.accord === envoyee.accord) x.publication.a_envoyer = false;
    });
  }

  if (contact) { joignable = true; derniereErreur = ''; }
  await file.supprimerSi(id, (x) => x.termine && !aEnvoyer(x));
}
