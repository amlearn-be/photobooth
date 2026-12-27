// Photos et réglages gardés sur l'appareil (IndexedDB), pour tenir sans internet.

const NOM = 'photobooth';
let ouverture = null;

function base() {
  ouverture ||= new Promise((ok, ko) => {
    const demande = indexedDB.open(NOM, 1);
    demande.onupgradeneeded = () => {
      demande.result.createObjectStore('captures', { keyPath: 'id' });
      demande.result.createObjectStore('divers');
    };
    demande.onsuccess = () => {
      demande.result.onclose = () => { ouverture = null; }; // fermée par le navigateur : à rouvrir
      ok(demande.result);
    };
    demande.onerror = () => { ouverture = null; ko(demande.error); };
  });
  return ouverture;
}

async function transaction(magasin, mode, travail) {
  const db = await base();
  return new Promise((ok, ko) => {
    // « strict » : l'écriture est sur le disque avant d'être déclarée faite.
    const t = db.transaction(magasin, mode, { durability: 'strict' });
    let resultat;
    t.oncomplete = () => ok(resultat);
    t.onabort = () => ko(t.error);
    travail(t.objectStore(magasin), (valeur) => { resultat = valeur; });
  });
}

export const ajouter = (capture) => transaction('captures', 'readwrite', (s) => s.put(capture));
export const lire = (id) => transaction('captures', 'readonly', (s, rendre) => {
  s.get(id).onsuccess = (e) => rendre(e.target.result);
});
export const toutes = () => transaction('captures', 'readonly', (s, rendre) => {
  s.getAll().onsuccess = (e) => rendre(e.target.result);
});

/** Lecture et écriture dans la même transaction : deux modifications ne s'écrasent pas. */
export const modifier = (id, changer) => transaction('captures', 'readwrite', (s, rendre) => {
  s.get(id).onsuccess = (e) => {
    const capture = e.target.result;
    if (!capture) return;
    changer(capture);
    s.put(capture);
    rendre(capture);
  };
});

export const supprimerSi = (id, condition) => transaction('captures', 'readwrite', (s) => {
  s.get(id).onsuccess = (e) => {
    if (e.target.result && condition(e.target.result)) s.delete(id);
  };
});

export const noter = (cle, valeur) => transaction('divers', 'readwrite', (s) => s.put(valeur, cle));
export const oublier = (cle) => transaction('divers', 'readwrite', (s) => s.delete(cle));
export const rappeler = (cle) => transaction('divers', 'readonly', (s, rendre) => {
  s.get(cle).onsuccess = (e) => rendre(e.target.result);
});
