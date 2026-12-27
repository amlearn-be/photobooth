// Archive ZIP sans compression (les JPEG le sont déjà).

const TABLE = new Uint32Array(256).map((_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(octets) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < octets.length; i++) c = TABLE[(c ^ octets[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function entete(taille, champs) {
  const vue = new DataView(new ArrayBuffer(taille));
  let position = 0;
  for (const [octets, valeur] of champs) {
    if (octets === 2) vue.setUint16(position, valeur, true);
    else vue.setUint32(position, valeur, true);
    position += octets;
  }
  return new Uint8Array(vue.buffer);
}

/** @param {{nom: string, blob: Blob}[]} fichiers */
export async function zip(fichiers) {
  const morceaux = [];
  const index = [];
  const maintenant = new Date();
  const heure = (maintenant.getHours() << 11) | (maintenant.getMinutes() << 5) | (maintenant.getSeconds() >> 1);
  const jour = ((maintenant.getFullYear() - 1980) << 9) | ((maintenant.getMonth() + 1) << 5) | maintenant.getDate();
  let position = 0;

  for (const { nom, blob } of fichiers) {
    const octets = new Uint8Array(await blob.arrayBuffer());
    const titre = new TextEncoder().encode(nom);
    const somme = crc32(octets);
    const commun = [[2, 20], [2, 0x0800], [2, 0], [2, heure], [2, jour], [4, somme], [4, octets.length], [4, octets.length], [2, titre.length], [2, 0]];
    const local = entete(30, [[4, 0x04034B50], ...commun]);
    morceaux.push(local, titre, blob); // le blob, pas ses octets : la mémoire se libère au fur et à mesure
    index.push(entete(46, [[4, 0x02014B50], [2, 20], ...commun, [2, 0], [2, 0], [2, 0], [4, 0], [4, position]]), titre);
    position += local.length + titre.length + octets.length;
  }

  const tailleIndex = index.reduce((total, m) => total + m.length, 0);
  const fin = entete(22, [[4, 0x06054B50], [2, 0], [2, 0], [2, fichiers.length], [2, fichiers.length], [4, tailleIndex], [4, position], [2, 0]]);
  return new Blob([...morceaux, ...index, fin], { type: 'application/zip' });
}
