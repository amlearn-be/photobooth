// Tout ce que l'invité lit, en français et en anglais. L'administration et les réglages
// de la borne, réservés à l'organisateur, restent en français.

const TEXTES = {
  fr: {
    commencer: 'Commencer',
    accord_personnes: (ecran) => `En prenant une photo, vous confirmez que toutes les personnes photographiées sont d’accord. Ensuite, vous choisissez de la garder, ${ecran ? 'de l’afficher sur le grand écran ' : ''}ou de l’effacer.`,
    que_devient: 'Que devient ma photo ?',
    que_devient_titre: 'Que devient ma photo ?',
    compris: 'J’ai compris',
    partenaires: 'Partenaires de l’événement',
    evenement_clos: 'Cet événement est terminé. La borne ne prend plus de photo.',
    effacee: 'Photo effacée. Rien n’a été gardé ni envoyé.',

    choix_format: 'Que voulez-vous faire ?',
    photo: 'Photo',
    photo_aide: 'Une seule pose',
    bande: '4 poses',
    bande_aide: 'En grille 2 × 2',
    choix_cadre: 'Choisissez votre cadre',
    classique: 'Classique',
    confettis: 'Confettis',
    sobre: 'Sobre (photo pleine)',
    annuler: 'Annuler',

    camera_prepare: 'La caméra se prépare…',
    pose: (n, total) => `Pose ${n} sur ${total}`,
    regardez: 'Regardez la caméra',
    preparation: 'Préparation…',
    reessayer: 'Réessayer',
    photos_exemple: 'Utiliser les photos d’exemple',
    exemple_absent: 'Les photos d’exemple ne sont pas disponibles.',
    camera_absente_navigateur: 'Ce navigateur ne donne pas accès à la caméra (la page doit être en https).',
    camera_refusee: 'La caméra est refusée. Autorisez-la dans la barre d’adresse, puis recommencez.',
    camera_introuvable: 'Aucune caméra trouvée. Branchez la webcam, puis recommencez.',
    camera_muette: 'La caméra ne répond pas. Fermez les autres applications qui l’utilisent, puis recommencez.',
    camera_panne: 'La caméra ne démarre pas. Appelez l’organisateur.',

    votre_photo: 'Votre photo',
    garder_question: 'Gardez-vous cette photo ?',
    accord_mineurs: 'Pour le grand écran : aucun mineur sur la photo, ou son parent est d’accord.',
    accord_manquant: 'Pour l’afficher, cochez la case ci-dessus. Sinon, choisissez « Garder sans l’afficher ».',
    garder_ecran: 'Garder et afficher sur le grand écran',
    garder_prive: 'Garder sans l’afficher',
    garder: 'Garder',
    recommencer: 'Recommencer',
    ne_pas_garder: 'Ne pas garder',
    enregistrement_impossible: 'La photo n’a pas pu être enregistrée sur cette borne. Appelez l’organisateur.',

    merci: 'Merci, votre photo est gardée !',
    merci_demo: 'Démonstration : la photo n’est enregistrée nulle part.',
    sur_telephone: 'Votre photo sur votre téléphone',
    scannez: 'Scannez ce code avec l’appareil photo.',
    code_qr: 'Code QR de votre photo',
    envoi_en_cours: 'Envoi en cours…',
    en_ligne: 'Votre photo est en ligne.',
    sans_internet: 'Pas d’internet pour le moment. Scannez maintenant : la page affichera la photo dès son arrivée.',
    envoi_refuse: 'Le serveur a refusé la photo. Elle reste sur cette borne : prévenez l’organisateur.',
    passera: 'Votre photo passera sur le grand écran.',
    passera_validation: 'Votre photo passera sur le grand écran quand l’organisateur l’aura validée.',
    ne_plus_afficher: 'Ne plus l’afficher',
    retrait_demande: 'Demande de retrait notée…',
    retrait_fait: 'Elle ne sera pas affichée.',
    telecharger_photo: 'Télécharger la photo',
    airdrop: 'Recevoir par AirDrop',
    airdrop_titre: 'Recevoir la photo par AirDrop',
    airdrop_iphone: 'Sur votre iPhone',
    airdrop_iphone_aide: 'Ouvrez le centre de contrôle et gardez le doigt sur le bloc du Wi-Fi. Touchez AirDrop, puis « Tout le monde pendant 10 minutes ».',
    airdrop_ecran: 'Sur cet écran',
    airdrop_ecran_aide: 'Touchez « Envoyer », puis AirDrop, puis le nom de votre iPhone.',
    airdrop_code: 'Si un code est demandé',
    airdrop_code_aide: 'Touchez « Obtenir le code AirDrop » sur votre iPhone, puis tapez ce code ici.',
    airdrop_envoyer: 'Envoyer',
    airdrop_panne: 'L’envoi ne s’est pas ouvert. Appelez l’organisateur.',
    airdrop_panne_qr: 'L’envoi ne s’est pas ouvert. Prenez votre photo avec le code QR.',
    fermer: 'Fermer',
    terminer: 'Terminer',
    retour: (s) => `Retour à l’accueil dans ${s} s`,
    retour_efface: (s) => `Sans réponse, la photo sera effacée dans ${s} s`,

    info_effacer: (secondes) => `Si vous choisissez « Ne pas garder », ou si vous ne touchez plus l’écran pendant ${secondes} secondes avant de choisir, la photo est effacée aussitôt et n’est envoyée nulle part.`,
    info_garder: 'Si vous la gardez, elle est enregistrée sur cette borne, puis envoyée sur un serveur (Supabase, région européenne). La page est hébergée par GitHub.',
    info_lien: (qr) => (qr ? 'Toute personne qui possède le lien ou le code QR de votre photo peut la voir.' : 'Toute personne qui possède le lien de votre photo peut la voir. Cette borne ne le donne pas : demandez votre photo à l’organisateur.'),
    info_airdrop: 'Par AirDrop, elle va directement de cet iPad à votre iPhone. Si un code est demandé, vous restez 30 jours dans la liste « Autres contacts connus » de cet iPad.',
    info_organisateur: 'L’organisateur peut voir et télécharger toutes les photos gardées.',
    info_ecran: 'Elle n’apparaît sur le grand écran que si vous choisissez de l’y afficher.',
    info_ecran_validation: 'Elle n’apparaît sur le grand écran que si vous le choisissez et si l’organisateur la valide.',
    info_conservation: (jours, date) => `L’organisateur prévoit d’effacer les photos ${date ? `après le ${date}` : `${jours} jour${jours > 1 ? 's' : ''} après l’événement`}. Une copie peut rester lisible environ une heure après l’effacement.`,
    info_retrait: (contact) => (contact ? `Pour faire retirer une photo : ${contact}.` : 'Pour faire retirer une photo, adressez-vous à l’organisateur.'),
    info_demo: 'Mode démonstration : les photos restent dans ce navigateur, aucune n’est envoyée sur un serveur.',

    recherche: 'Recherche de la photo…',
    page_serveur: 'Impossible de joindre le serveur. Vérifiez votre connexion.',
    page_pas_arrivee: 'Votre photo n’est pas encore arrivée, ou elle a déjà été effacée. Gardez cette page ouverte ou revenez plus tard.',
    page_indisponible: 'Cette photo n’est plus disponible, ou la connexion a été coupée.',
    page_incomplet: 'Ce lien est incomplet.',
    page_limite: (date) => `Téléchargez-la maintenant. L’organisateur prévoit d’effacer les photos après le ${date}.`,
    page_telecharger: 'Télécharger',
    page_partager: 'Partager ou enregistrer',
    page_verifier: 'Vérifier à nouveau',
  },

  en: {
    commencer: 'Start',
    accord_personnes: (ecran) => `By taking a photo, you confirm that everyone in it agrees. You then choose to keep it, ${ecran ? 'show it on the big screen ' : ''}or delete it.`,
    que_devient: 'What happens to my photo?',
    que_devient_titre: 'What happens to my photo?',
    compris: 'Got it',
    partenaires: 'Event partners',
    evenement_clos: 'This event is over. The booth no longer takes photos.',
    effacee: 'Photo deleted. Nothing was kept or sent.',

    choix_format: 'What would you like to do?',
    photo: 'Photo',
    photo_aide: 'A single shot',
    bande: '4 shots',
    bande_aide: 'In a 2 × 2 grid',
    choix_cadre: 'Choose your frame',
    classique: 'Classic',
    confettis: 'Confetti',
    sobre: 'Plain (full photo)',
    annuler: 'Cancel',

    camera_prepare: 'Getting the camera ready…',
    pose: (n, total) => `Shot ${n} of ${total}`,
    regardez: 'Look at the camera',
    preparation: 'Preparing…',
    reessayer: 'Try again',
    photos_exemple: 'Use the sample photos',
    exemple_absent: 'The sample photos are not available.',
    camera_absente_navigateur: 'This browser gives no access to the camera (the page must use https).',
    camera_refusee: 'Camera access was denied. Allow it in the address bar, then try again.',
    camera_introuvable: 'No camera found. Plug in the webcam, then try again.',
    camera_muette: 'The camera is not responding. Close other apps using it, then try again.',
    camera_panne: 'The camera will not start. Please call the organiser.',

    votre_photo: 'Your photo',
    garder_question: 'Keep this photo?',
    accord_mineurs: 'For the big screen: no minors in the photo, or their parent agrees.',
    accord_manquant: 'To show it, tick the box above. Otherwise, choose “Keep without showing”.',
    garder_ecran: 'Keep and show on the big screen',
    garder_prive: 'Keep without showing',
    garder: 'Keep',
    recommencer: 'Retake',
    ne_pas_garder: 'Don’t keep',
    enregistrement_impossible: 'The photo could not be saved on this booth. Please call the organiser.',

    merci: 'Thank you, your photo is saved!',
    merci_demo: 'Demo: the photo is not saved anywhere.',
    sur_telephone: 'Your photo on your phone',
    scannez: 'Scan this code with your camera.',
    code_qr: 'QR code of your photo',
    envoi_en_cours: 'Sending…',
    en_ligne: 'Your photo is online.',
    sans_internet: 'No internet right now. Scan the code anyway: the page will show the photo once it arrives.',
    envoi_refuse: 'The server refused the photo. It stays on this booth: please tell the organiser.',
    passera: 'Your photo will appear on the big screen.',
    passera_validation: 'Your photo will appear on the big screen once the organiser approves it.',
    ne_plus_afficher: 'Don’t show it',
    retrait_demande: 'Removal requested…',
    retrait_fait: 'It will not be shown.',
    telecharger_photo: 'Download the photo',
    airdrop: 'Get it by AirDrop',
    airdrop_titre: 'Get the photo by AirDrop',
    airdrop_iphone: 'On your iPhone',
    airdrop_iphone_aide: 'Open Control Centre, then touch and hold the Wi-Fi block. Tap AirDrop, then “Everyone for 10 Minutes”.',
    airdrop_ecran: 'On this screen',
    airdrop_ecran_aide: 'Tap “Send”, then AirDrop, then the name of your iPhone.',
    airdrop_code: 'If a code is requested',
    airdrop_code_aide: 'Tap “Get AirDrop Code” on your iPhone, then type that code here.',
    airdrop_envoyer: 'Send',
    airdrop_panne: 'Sharing did not open. Please call the organiser.',
    airdrop_panne_qr: 'Sharing did not open. Use the QR code to get your photo.',
    fermer: 'Close',
    terminer: 'Finish',
    retour: (s) => `Back to the start in ${s} s`,
    retour_efface: (s) => `Without an answer, the photo will be deleted in ${s} s`,

    info_effacer: (secondes) => `If you choose “Don’t keep”, or do not touch the screen for ${secondes} seconds before choosing, the photo is deleted immediately and sent nowhere.`,
    info_garder: 'If you keep it, it is saved on this booth, then sent to a server (Supabase, European region). The page is hosted by GitHub.',
    info_lien: (qr) => (qr ? 'Anyone with the link or the QR code of your photo can see it.' : 'Anyone with the link of your photo can see it. This booth does not give it out: ask the organiser for your photo.'),
    info_airdrop: 'By AirDrop, it goes straight from this iPad to your iPhone. If a code is requested, you stay in this iPad’s “Other Known” contacts for 30 days.',
    info_organisateur: 'The organiser can see and download every photo that is kept.',
    info_ecran: 'It only appears on the big screen if you choose to show it.',
    info_ecran_validation: 'It only appears on the big screen if you choose so and the organiser approves it.',
    info_conservation: (jours, date) => `The organiser plans to delete the photos ${date ? `after ${date}` : `${jours} day${jours > 1 ? 's' : ''} after the event`}. A copy may remain readable for about an hour after deletion.`,
    info_retrait: (contact) => (contact ? `To have a photo removed: ${contact}.` : 'To have a photo removed, ask the organiser.'),
    info_demo: 'Demo mode: photos stay in this browser, none is sent to a server.',

    recherche: 'Looking for the photo…',
    page_serveur: 'The server cannot be reached. Check your connection.',
    page_pas_arrivee: 'Your photo has not arrived yet, or has already been deleted. Keep this page open or come back later.',
    page_indisponible: 'This photo is no longer available, or the connection was lost.',
    page_incomplet: 'This link is incomplete.',
    page_limite: (date) => `Download it now. The organiser plans to delete the photos after ${date}.`,
    page_telecharger: 'Download',
    page_partager: 'Share or save',
    page_verifier: 'Check again',
  },
};

export const CLES = Object.fromEntries(Object.entries(TEXTES).map(([l, textes]) => [l, Object.keys(textes)]));

let courante = 'fr';
export const langue = () => courante;

/** Espaces insécables du français : ni « : », ni « ? », ni un guillemet fermant ne commence une ligne. */
export const insecables = (texte) => texte.replace(/ (?=[:;?!»])/g, '\u00A0').replace(/« /g, '«\u00A0');

export function t(cle, ...valeurs) {
  const texte = TEXTES[courante][cle];
  if (texte === undefined) throw new Error(`Texte absent : ${cle}`);
  const lu = typeof texte === 'function' ? texte(...valeurs) : texte;
  return courante === 'fr' ? insecables(lu) : lu;
}

/** Change la langue et les textes fixes de la page (attributs data-t, data-t-alt et data-t-aria). */
export function choisirLangue(nouvelle) {
  courante = TEXTES[nouvelle] ? nouvelle : 'fr';
  if (typeof document === 'undefined') return;
  document.documentElement.lang = courante;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  for (const e of document.querySelectorAll('[data-t-alt]')) e.alt = t(e.dataset.tAlt);
  for (const e of document.querySelectorAll('[data-t-aria]')) e.setAttribute('aria-label', t(e.dataset.tAria));
}
