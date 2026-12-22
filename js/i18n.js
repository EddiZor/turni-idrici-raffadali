/**
 * Turni Idrici Raffadali — Internazionalizzazione (Italiano / Inglese)
 *
 * Gestisce traduzioni UI, formattazione date/giorni e persistenza lingua in localStorage.
 */

import { CONFIG } from './config.js?v=21';

export const SUPPORTED_LANGS = ['it', 'en'];

const TRANSLATIONS = {
  it: {
    appTitle: 'Turni Idrici Raffadali',
    loadingSubtitle: 'Caricamento turni settimanali…',
    waitingSubtitle: 'In attesa di aggiornamento…',
    installApp: 'Installa App',
    refreshAria: 'Aggiorna turni dal foglio ufficiale',
    refreshTitle: 'Aggiorna turni',
    settingsAria: 'Apri impostazioni (condivisione, GPS, notifiche, informazioni)',
    settingsTitle: 'Impostazioni',
    langSwitchAria: 'Passa alla lingua inglese',
    langSwitchTitle: 'Cambia lingua (IT / EN)',
    themeToLightAria: 'Attiva tema chiaro',
    themeToLightTitle: 'Passa al tema chiaro',
    themeToDarkAria: 'Attiva tema scuro',
    themeToDarkTitle: 'Passa al tema scuro',

    demoSubtitle: 'Modalità Demo • Calendario simulato ({count} zone)',
    liveSubtitle: 'Aggiornato: {time} • Scheda {sheet}',
    demoBanner:
      'Modalità Demo attiva — dati di esempio realistici. Configura APPS_SCRIPT_URL in js/config.js per collegare il foglio ufficiale.',
    offlineBannerWithTime:
      'Foglio Google non raggiungibile — mostrati gli ultimi dati salvati ({time}).',
    offlineBannerGeneric:
      'Foglio Google non raggiungibile — mostrati gli ultimi dati salvati sul dispositivo.',
    errorBanner:
      'Impossibile accedere al foglio Google ufficiale e nessun dato salvato in locale.',
    sheetHelpBtn: 'Come risolvere',

    iosTitle: 'Installa su iPhone / iPad',
    iosTextHtml:
      'Tocca <strong>Condividi</strong> e poi <strong>Aggiungi alla schermata Home</strong> per avere l’app subito pronta e attivare anche le notifiche.',
    iosCloseAria: 'Chiudi suggerimento iOS',

    favoritesTitle: 'Le tue zone',
    allZonesTabLabel: 'Tutte le zone',
    resetFavoritesBtn: 'Azzera scelta',
    browseOtherZonesBtn: 'Verifica altre zone',
    backToFavoritesBtn: '← Le tue zone',
    toastFavoritesReset: 'Scelta zona azzerata: puoi selezionarne una nuova.',
    searchSectionTitle: 'Cerca la tua via o zona',
    searchPlaceholder: 'Es. Lenin, F16, B 12, Curiel, Buagimi, Zona 8…',
    searchAria: 'Cerca la tua via o zona',
    searchClearAria: 'Cancella ricerca',
    searchHintHtml:
      'Puoi scrivere anche solo il nome o il codice (es. <strong>lenin</strong>, <strong>f16</strong>, <strong>b 12</strong>) senza «Via» o «Piazza».',

    onboardingTitle: 'Scegli la tua zona in un attimo',
    onboardingSubtitle:
      'Cerca la tua via qui sotto e tocca «Segui»: la tua zona resterà sempre fissata qui in alto.',
    onboardingSearchBtn: 'Cerca la mia via',
    onboardingSettingsHint: 'Vuoi attivare notifiche o GPS?',
    onboardingSettingsBtn: 'Apri Impostazioni',

    nextShiftEyebrow: 'Prossimo turno',
    noticeEyebrow: 'Avviso servizio',
    weekStatusEyebrow: 'Stato settimana',
    noShiftWeek: 'Nessun turno previsto nei prossimi giorni',
    noShiftMini: 'Nessun turno',
    noticeMiniPrefix: 'Avviso',
    noticePillValue: 'Rinvio',
    todayTag: 'Oggi',
    tomorrowTag: 'Domani',
    shiftSingular: 'turno',
    shiftPlural: 'turni',
    shiftsInTable: '{count} {word} in tabella',
    follow: 'Segui',
    followed: 'Seguita',
    followZoneAria: 'Aggiungi {name} alle tue zone',
    unfollowZoneAria: 'Rimuovi {name} dalle tue zone',
    streetsInZone: 'Vie incluse nella zona',
    streetsOfZone: 'Vie della zona',
    streetsUnavailable: 'Elenco vie non disponibile.',
    scrollDaysLeftAria: 'Scorri ai giorni precedenti',
    scrollDaysRightAria: 'Scorri ai giorni successivi',
    weekGridAria: 'Turni dei giorni per {name}',
    dayTooltipNone: '{date}: nessun turno',
    dayTooltipTime: '{date}: erogazione ore {time}',
    dayTooltipNotice: '{date}: {text}',

    suggestionsHeaderExact: 'Corrispondenze trovate negli elenchi',
    suggestionsHeaderFuzzy: 'Forse cercavi una di queste vie?',
    suggestionsTip: 'Tocca per selezionare',
    similarTag: 'simile',
    matchFoundLabel: 'Via trovata',
    matchSimilarLabel: 'Corrispondenza simile',
    matchRangeLabel: 'Via nel tratto',
    zonesCountAll: '{total} zone',
    zonesCountFiltered: '{found} di {total} zone',
    zonesCountSimilarOne: '1 proposta simile',
    zonesCountSimilarMany: '{found} proposte simili',
    emptySearchTitle: 'Nessuna zona trovata per «{query}»',
    emptySearchHint:
      'Prova con il solo nome della via (es. «Lenin», «Curiel», «Umberto», «Buagimi»), un codice («F16», «B 12») o la zona («8», «11A»).',

    // Settings Modal
    settingsHeading: 'Impostazioni',
    settingsSubtitle: 'Gestisci condivisione, GPS, notifiche, installazione, stato del foglio Google e informazioni sull’app.',
    settingsCloseBtn: 'Chiudi',
    settingsCloseAria: 'Chiudi impostazioni',

    // Push / Notifiche turni
    pushTitle: 'Notifiche turni',
    pushStatusChecking: 'Verifica…',
    pushStatusActive: 'Attive',
    pushStatusInactive: 'Disattivate',
    pushStatusDenied: 'Bloccate',
    pushStatusIos: 'Aggiungi a Home',
    pushStatusUnconfigured: 'In preparazione',
    pushStatusUnsupported: 'Non disponibili',
    pushDescActiveWithFavs:
      'Notifiche attive su questo dispositivo per {count} {word}. Puoi inviare subito una notifica di prova.',
    pushZoneWordOne: 'la zona seguita',
    pushZoneWordMany: 'le zone seguite',
    pushDescActiveNoFavs:
      'Notifiche attive: segui almeno una zona per ricevere gli avvisi mirati o invia subito una notifica di prova.',
    pushDescInactive:
      'Attiva le notifiche per ricevere un avviso su questo dispositivo appena viene pubblicato o spostato un turno.',
    pushDescDenied: 'Il browser sta bloccando le notifiche per questa app.',
    pushDescIos:
      'Su iPhone e iPad le notifiche funzionano dopo aver aggiunto l’app alla schermata Home.',
    pushDescUnconfigured:
      'Gli avvisi automatici quando cambia un orario non sono ancora attivi. Nel frattempo puoi consultare sempre qui i turni aggiornati in tempo reale.',
    pushDescUnsupported:
      'Questo browser non supporta le notifiche, ma puoi comunque consultare i turni anche senza connessione.',
    pushDescChecking: 'Controllo disponibilità delle notifiche…',
    pushBtnEnable: 'Attiva notifiche',
    pushBtnDisable: 'Disattiva',
    pushBtnTest: 'Invia notifica di prova',
    pushBtnSendingTest: 'Invio…',
    pushBtnDeniedHelp: 'Come sbloccarle',
    pushBtnIosHelp: 'Vedi come fare',
    pushBtnUnconfigured: 'In preparazione',
    pushBtnUnsupported: 'Non disponibili',
    pushBtnWait: 'Attendi…',
    pushDeniedGuideTitle: 'Come riattivare le notifiche bloccate:',
    pushDeniedStep1: 'Tocca l’icona del lucchetto o delle impostazioni accanto all’indirizzo del sito.',
    pushDeniedStep2Html: 'Apri <em>Autorizzazioni → Notifiche</em> e imposta su <strong>Consenti</strong>.',
    pushDeniedStep3: 'Ricarica la pagina e premi di nuovo il pulsante qui sopra.',
    pushTestTitle: 'Turni Idrici Raffadali — Notifica attiva',
    pushTestBodyWithFav: '{zone}: prossimo turno {detail}.',
    pushTestBodyNoFav: 'Le notifiche sono attive su questo dispositivo! Segui la tua zona nella home per ricevere gli avvisi mirati.',
    pushChangeTitle: 'Aggiornamento turni — {zone}',
    pushChangeBody: 'Nuovo orario o variazione rilevata: {detail}.',
    pushDeliveryDayLabel: 'Avvisami il giorno previsto di erogazione',
    pushDeliveryDayDesc:
      'Invia automaticamente una notifica sul dispositivo nel giorno in cui è prevista l’erogazione per la tua zona seguita.',
    pushDeliveryDayDescNoFav:
      'Segui prima almeno una tua zona nella home per ricevere la notifica nel giorno previsto di erogazione.',
    pushDeliveryDayTitle: 'Erogazione idrica oggi — {zone}',
    pushDeliveryDayBodyTime: 'Oggi ({date}) erogazione prevista dalle ore {time}.',
    pushDeliveryDayBodyNotice: 'Avviso per oggi ({date}): {notice}',
    toastDeliveryDayEnabled: 'Avviso nel giorno di erogazione attivato.',
    toastDeliveryDayDisabled: 'Avviso nel giorno di erogazione disattivato.',
    toastDeliveryDayNeedFav: 'Opzione salvata: seleziona la tua zona nella home per ricevere l’avviso nel giorno di erogazione.',
    toastPushTestSent: 'Notifica di prova inviata!',

    // Geolocation
    geoTitle: 'Geolocalizzazione',
    geoStatusOff: 'Disattivata',
    geoStatusDenied: 'Permesso negato',
    geoStatusUnsupported: 'Non supportata',
    geoStatusLocating: 'Rilevamento…',
    geoStatusReady: 'Attiva (pronta)',
    geoStatusError: 'Errore GPS',
    geoStatusOutOfArea: 'Fuori area',
    geoStatusInArea: 'A Raffadali',
    geoDescOff:
      'Disattivata di default: attivala solo quando ti trovi a Raffadali nella via della fornitura idrica, per evitare posizionamenti fuori area.',
    geoDescOn:
      'Attiva su richiesta: tocca «Rileva posizione» solo quando sei nella via della fornitura a Raffadali.',
    geoDescUnsupported:
      'Questo browser o dispositivo non supporta la geolocalizzazione. Usa la barra di ricerca per trovare la tua via.',
    geoBtnEnable: 'Attiva GPS',
    geoBtnDisable: 'Disattiva',
    geoBtnDetect: 'Rileva posizione',
    geoBtnRefresh: 'Aggiorna posizione',
    geoBtnWait: 'Attendi…',
    geoBtnUnavailable: 'Non disponibile',
    geoLocatingText: 'Rilevamento posizione GPS in corso (solo su tua richiesta)…',
    geoOutOfAreaTitle: 'Posizione fuori dal Comune di Raffadali',
    geoOutOfAreaDetailMunicipality: 'Comune rilevato: {place} (~{km} km da Raffadali)',
    geoOutOfAreaDetailDistance: 'Distanza stimata: circa {km} km dal centro di Raffadali',
    geoOutOfAreaBody:
      '{detail}. La ricerca e le tue zone non sono state modificate: usa la barra di ricerca per trovare la via della tua fornitura.',
    geoDetectedTitle: 'Posizione rilevata: {street}{accuracy}',
    geoMatchedBody: 'Corrispondenza trovata: {zone} ({matchedStreet}).',
    geoShowZoneBtn: 'Mostra {zone}',
    geoNoDirectMatchBody:
      'Nessuna corrispondenza automatica diretta per questa via: prova a cercarla manualmente per vedere le vie vicine.',
    geoSearchStreetBtn: 'Cerca «{street}»',
    geoInAreaNoStreetTitle: 'Ti trovi nell’area di Raffadali{accuracy}',
    geoInAreaNoStreetBody:
      'Non è stato possibile ricavare automaticamente il nome della via (connessione assente o via non mappata). Usa la barra di ricerca.',
    geoErrDenied: 'Permesso posizione negato dal browser. Puoi riattivarlo dalle impostazioni del sito.',
    geoErrUnavailable: 'Segnale GPS non disponibile al momento. Riprova all’aperto o usa la ricerca manuale.',
    geoErrTimeout: 'Tempo scaduto durante il rilevamento della posizione. Riprova.',
    geoErrUnknown: 'Impossibile rilevare la posizione in questo momento.',

    // Install status card (Settings)
    installCardTitle: 'Installazione App',
    installBadgeInstalled: 'Installata',
    installBadgeReady: 'Pronta da installare',
    installBadgeIos: 'Aggiungi a Home',
    installBadgeMac: 'Aggiungi al Dock',
    installBadgeBrowser: 'Da browser',
    installDescInstalled:
      'Stai già usando l’app in modalità autonoma (installata su questo dispositivo). Funziona anche offline.',
    installDescReady:
      'Puoi installare subito l’app su questo dispositivo per aprirla come applicazione autonoma senza barra del browser.',
    installDescIos:
      'Su iPhone e iPad tocca Condividi (□↑) nella barra del browser e scegli «Aggiungi alla schermata Home» per installare l’app e attivare anche le notifiche.',
    installDescMacSafari:
      'Su Mac con Safari apri il menu File → «Aggiungi al Dock» (oppure Condividi → Aggiungi al Dock) per installarla come app autonoma.',
    installDescManual:
      'Per installarla su PC o tablet Android apri il menu del browser (⋮) e scegli «Installa app» o «Aggiungi a schermata Home».',

    // Sheet Status & Recovery
    sheetStatusTitle: 'Collegamento Foglio Google',
    sheetStatusDemo: 'Modalità Demo',
    sheetStatusLive: 'Collegato',
    sheetStatusOffline: 'Copia locale (offline)',
    sheetStatusError: 'Non raggiungibile',
    sheetStatusDescDemo:
      'L’app sta usando i dati dimostrativi locali perché APPS_SCRIPT_URL non è ancora configurato in js/config.js.',
    sheetStatusDescLive:
      'Collegamento attivo al foglio ufficiale. Ultima lettura: {time}.',
    sheetStatusDescOffline:
      'Il foglio Google non ha risposto all’ultimo tentativo: stai vedendo la copia salvata il {time}.',
    sheetStatusDescError:
      'Impossibile leggere i dati dal foglio Google ufficiale e nessuna copia locale è disponibile.',
    sheetRetryBtn: 'Riprova connessione',
    sheetOpenOfficialBtn: 'Apri foglio Google ufficiale ↗',
    sheetRecoveryTitle: 'Impossibile accedere al foglio Google ufficiale',
    sheetRecoveryIntro:
      'Può dipendere da un problema momentaneo di rete o da una modifica sul foglio. Prova questi passaggi in ordine:',
    sheetRecoveryStep1:
      'Controlla che Wi-Fi o dati mobili siano attivi e premi «Riprova connessione».',
    sheetRecoveryStep2:
      'Se la connessione funziona, apri direttamente il foglio Google ufficiale dal pulsante qui sotto per consultare comunque gli orari.',
    sheetRecoveryStep3:
      'Se il foglio Google si apre ma l’app continua a dare errore, segnala al gestore di verificare il deploy di Google Apps Script (permessi «Chiunque») e che la scheda si chiami ancora «SETTIMANALE».',
    sheetRecoveryDetailLabel: 'Dettaglio tecnico:',

    // Duplicate instance overlay
    dupTitleAlreadyOpen: 'App già aperta su questo dispositivo',
    dupDescAlreadyOpen:
      'Turni Idrici Raffadali è già in esecuzione in un’altra scheda o finestra. Per evitare doppie esecuzioni, l’app resta attiva in una sola istanza alla volta.',
    dupTitleTakenOver: 'Sessione trasferita in un’altra finestra',
    dupDescTakenOver:
      'Hai scelto di usare Turni Idrici Raffadali in un’altra scheda o finestra su questo dispositivo. Questa istanza è stata messa in pausa.',
    dupBtnUseHere: 'Usa questa finestra',
    dupBtnBringBack: 'Riporta qui l’app',
    dupBtnActivating: 'Attivazione…',
    dupBtnClose: 'Chiudi scheda',
    dupTakeoverFailNote:
      'Chiudi l’altra scheda già aperta e poi premi di nuovo «Usa questa finestra».',
    dupCloseManualNote:
      'Se il browser non chiude automaticamente la scheda, chiudila manualmente e torna alla finestra già aperta.',

    // Share QR & WhatsApp card (Settings & Footer)
    shareCardTitle: 'Condividi l’app (QR Code)',
    shareCardDesc:
      'Fai inquadrare questo QR Code dalla fotocamera di un altro smartphone o tablet per aprire e installare subito l’app.',
    shareWhatsappBtn: 'Condividi su WhatsApp',
    shareWhatsappCardDesc:
      'Invia subito il link dell’app a familiari, amici e vicini su WhatsApp con un messaggio già pronto.',
    shareWhatsappText:
      'Turni Idrici Raffadali — Controlla subito i turni di erogazione della tua zona (app gratuita e installabile): {url}',
    shareLinkBtn: 'Condividi link',
    shareDownloadQrBtn: 'Scarica locandina QR',
    toastLinkCopied: 'Link dell’app copiato negli appunti!',

    // About Developer, Minimal Permissions & Independence Notice
    aboutHeading: 'Sviluppatore, Permessi e Indipendenza',
    aboutAuthorHtml:
      'Sviluppata da <strong>EddiZor</strong> come progetto indipendente e gratuito per facilitare la consultazione dei turni idrici.',
    aboutPerm1: 'Nessun permesso richiesto automaticamente all’apertura dell’app.',
    aboutPerm2:
      'Nessun tracciamento e nessun accesso a contatti o file; la geolocalizzazione GPS è facoltativa e si attiva solo su tuo clic nelle Impostazioni.',
    aboutPerm3:
      'Le notifiche vengono richieste solo su tuo clic esplicito nelle Impostazioni; le zone preferite restano salvate esclusivamente sul tuo dispositivo.',
    independenceDisclaimerHtml:
      '<strong>Avviso di indipendenza:</strong> Turni Idrici Raffadali è un progetto indipendente sviluppato da <strong>EddiZor</strong> a scopo puramente informativo. Non ha alcun rapporto, affiliazione o collegamento con società o enti legati alla distribuzione dell’acqua (es. AICA) né con il Comune di Raffadali.',

    // Version & Updates
    versionCardTitle: 'Versione dell’app',
    versionUpToDate: 'Stai usando l’ultima versione disponibile ({version}).',
    versionChecking: 'Controllo nuovi aggiornamenti in corso…',
    versionUpdateAvailable: 'Nuova versione disponibile: {version}! Tocca «Aggiorna ora» per caricarla.',
    versionUpdateOffline: 'Impossibile verificare gli aggiornamenti senza connessione.',
    versionCheckBtn: 'Controlla aggiornamenti',
    versionCheckingBtn: 'Controllo…',
    updateBannerTitle: 'Nuovo aggiornamento disponibile ({version})',
    updateBannerTitleGeneric: 'Nuovo aggiornamento disponibile',
    updateBannerDesc: 'Tocca «Aggiorna ora» per caricare subito l’ultima versione dell’app.',
    updateApplyBtn: 'Aggiorna ora',
    updateApplyingBtn: 'Aggiornamento…',
    updateDismissAria: 'Chiudi avviso aggiornamento',
    toastUpToDate: 'L’app è già aggiornata ({version}).',
    toastUpdateFound: 'Trovato aggiornamento: {version}!',
    toastUpdateCheckOffline: 'Sei offline: riprova quando torna la connessione.',

    // Footer & Toasts
    footerNote:
      'Dati letti dal calendario settimanale dell’erogazione idrica del Comune di Raffadali.',
    footerOfficialLink: 'Apri foglio Google ufficiale ↗',
    footerMeta: 'PWA installabile • Funziona anche offline',
    toastOnlineRefresh: 'Connessione ripristinata. Aggiornamento turni…',
    toastInstalled: 'App installata correttamente sullo smartphone!',
    toastDemoRefreshed: 'Dati dimostrativi aggiornati.',
    toastLiveRefreshed: 'Turni aggiornati dal foglio ufficiale.',
    toastOfflineFallback: 'Foglio Google non raggiungibile: mostrati gli ultimi turni salvati.',
    toastFavAdded: '{name} aggiunta alle tue zone.',
    toastFavRemoved: '{name} rimossa dalle tue zone.',
    toastGeoDisabled: 'Geolocalizzazione disattivata.',
    toastGeoUnsupported: 'Geolocalizzazione non supportata su questo browser.',
    toastLangChanged: 'Lingua impostata su Italiano.'
  },

  en: {
    appTitle: 'Raffadali Water Schedule',
    loadingSubtitle: 'Loading water delivery schedule…',
    waitingSubtitle: 'Waiting for update…',
    installApp: 'Install App',
    refreshAria: 'Refresh schedule from official Google Sheet',
    refreshTitle: 'Refresh schedule',
    settingsAria: 'Open settings (sharing, GPS, notifications, about)',
    settingsTitle: 'Settings',
    langSwitchAria: 'Switch language to Italian',
    langSwitchTitle: 'Switch language (IT / EN)',
    themeToLightAria: 'Switch to light theme',
    themeToLightTitle: 'Switch to light theme',
    themeToDarkAria: 'Switch to dark theme',
    themeToDarkTitle: 'Switch to dark theme',

    demoSubtitle: 'Demo Mode • Simulated schedule ({count} zones)',
    liveSubtitle: 'Updated: {time} • Sheet {sheet}',
    demoBanner:
      'Demo Mode active — realistic sample data. Set APPS_SCRIPT_URL in js/config.js to connect the official Google Sheet.',
    offlineBannerWithTime:
      'Unable to reach the official Google Sheet — showing last saved data ({time}).',
    offlineBannerGeneric:
      'Unable to reach the official Google Sheet — showing last saved data on this device.',
    errorBanner:
      'Unable to access the official Google Sheet and no local backup is available.',
    sheetHelpBtn: 'How to fix',

    iosTitle: 'Install on iPhone / iPad',
    iosTextHtml:
      'Tap <strong>Share</strong> and then <strong>Add to Home Screen</strong> for instant access and push notifications.',
    iosCloseAria: 'Dismiss iOS tip',

    favoritesTitle: 'Your zones',
    allZonesTabLabel: 'All zones',
    resetFavoritesBtn: 'Reset selection',
    browseOtherZonesBtn: 'Check other zones',
    backToFavoritesBtn: '← Your zones',
    toastFavoritesReset: 'Zone selection cleared: you can pick a new one.',
    searchSectionTitle: 'Find your street or zone',
    searchPlaceholder: 'e.g. Lenin, F16, B 12, Curiel, Buagimi, Zone 8…',
    searchAria: 'Search your street or zone',
    searchClearAria: 'Clear search',
    searchHintHtml:
      'Type just the street name or code (e.g. <strong>lenin</strong>, <strong>f16</strong>, <strong>b 12</strong>) — no need for “Via” or “Piazza”.',

    onboardingTitle: 'Pick your zone in seconds',
    onboardingSubtitle:
      'Search for your street below and tap “Follow”: your zone will stay pinned right here at the top.',
    onboardingSearchBtn: 'Find my street',
    onboardingSettingsHint: 'Want push alerts or GPS?',
    onboardingSettingsBtn: 'Open Settings',

    nextShiftEyebrow: 'Next water delivery',
    noticeEyebrow: 'Service notice',
    weekStatusEyebrow: 'Schedule status',
    noShiftWeek: 'No water delivery scheduled in the coming days',
    noShiftMini: 'No delivery',
    noticeMiniPrefix: 'Notice',
    noticePillValue: 'Delayed',
    todayTag: 'Today',
    tomorrowTag: 'Tomorrow',
    shiftSingular: 'delivery',
    shiftPlural: 'deliveries',
    shiftsInTable: '{count} {word} listed',
    follow: 'Follow',
    followed: 'Following',
    followZoneAria: 'Add {name} to your zones',
    unfollowZoneAria: 'Remove {name} from your zones',
    streetsInZone: 'Streets included in this zone',
    streetsOfZone: 'Zone streets',
    streetsUnavailable: 'Street list unavailable.',
    scrollDaysLeftAria: 'Scroll to earlier days',
    scrollDaysRightAria: 'Scroll to later days',
    weekGridAria: 'Daily schedule for {name}',
    dayTooltipNone: '{date}: no water delivery',
    dayTooltipTime: '{date}: water delivery at {time}',
    dayTooltipNotice: '{date}: {text}',

    suggestionsHeaderExact: 'Matching streets found',
    suggestionsHeaderFuzzy: 'Did you mean one of these streets?',
    suggestionsTip: 'Tap to select',
    similarTag: 'similar',
    matchFoundLabel: 'Matched street',
    matchSimilarLabel: 'Close match',
    matchRangeLabel: 'Street in range',
    zonesCountAll: '{total} zones',
    zonesCountFiltered: '{found} of {total} zones',
    zonesCountSimilarOne: '1 close match',
    zonesCountSimilarMany: '{found} close matches',
    emptySearchTitle: 'No zone found for “{query}”',
    emptySearchHint:
      'Try just the street name (e.g. “Lenin”, “Curiel”, “Umberto”, “Buagimi”), a code (“F16”, “B 12”) or zone number (“8”, “11A”).',

    // Settings Modal
    settingsHeading: 'Settings',
    settingsSubtitle: 'Manage sharing, GPS, notifications, app installation, Google Sheet status, and app info.',
    settingsCloseBtn: 'Close',
    settingsCloseAria: 'Close settings',

    // Push / Schedule Notifications
    pushTitle: 'Schedule Notifications',
    pushStatusChecking: 'Checking…',
    pushStatusActive: 'On',
    pushStatusInactive: 'Off',
    pushStatusDenied: 'Blocked',
    pushStatusIos: 'Add to Home',
    pushStatusUnconfigured: 'Coming soon',
    pushStatusUnsupported: 'Unavailable',
    pushDescActiveWithFavs:
      'Notifications are active on this device for {count} {word}. You can send a test notification anytime.',
    pushZoneWordOne: 'followed zone',
    pushZoneWordMany: 'followed zones',
    pushDescActiveNoFavs:
      'Notifications are on: follow at least one zone for targeted alerts or send a test notification now.',
    pushDescInactive:
      'Turn on notifications to get alerted on this device whenever a schedule is published or changed.',
    pushDescDenied: 'Your browser is currently blocking notifications for this app.',
    pushDescIos:
      'On iPhone and iPad, notifications work after adding the app to your Home Screen.',
    pushDescUnconfigured:
      'Automatic alerts for schedule changes are not active yet. In the meantime, you can always check live schedules right here.',
    pushDescUnsupported:
      'This browser does not support notifications, but you can still check schedules even offline.',
    pushDescChecking: 'Checking notification availability…',
    pushBtnEnable: 'Enable notifications',
    pushBtnDisable: 'Disable',
    pushBtnTest: 'Send test notification',
    pushBtnSendingTest: 'Sending…',
    pushBtnDeniedHelp: 'How to unblock',
    pushBtnIosHelp: 'See how',
    pushBtnUnconfigured: 'Coming soon',
    pushBtnUnsupported: 'Unavailable',
    pushBtnWait: 'Please wait…',
    pushDeniedGuideTitle: 'How to unblock notifications:',
    pushDeniedStep1: 'Tap the lock or settings icon next to the website address.',
    pushDeniedStep2Html: 'Open <em>Permissions → Notifications</em> and set it to <strong>Allow</strong>.',
    pushDeniedStep3: 'Reload the page and tap the button above again.',
    pushTestTitle: 'Raffadali Water Schedule — Notifications On',
    pushTestBodyWithFav: '{zone}: next delivery {detail}.',
    pushTestBodyNoFav: 'Notifications are active on this device! Follow your zone on the home page for targeted alerts.',
    pushChangeTitle: 'Schedule updated — {zone}',
    pushChangeBody: 'New delivery time or notice detected: {detail}.',
    pushDeliveryDayLabel: 'Alert me on water delivery day',
    pushDeliveryDayDesc:
      'Automatically sends a device notification on the day water delivery is scheduled for your followed zone.',
    pushDeliveryDayDescNoFav:
      'Follow at least one zone on the home page first to receive alerts on your scheduled delivery day.',
    pushDeliveryDayTitle: 'Water delivery today — {zone}',
    pushDeliveryDayBodyTime: 'Today ({date}) water delivery is scheduled at {time}.',
    pushDeliveryDayBodyNotice: 'Notice for today ({date}): {notice}',
    toastDeliveryDayEnabled: 'Delivery-day alert enabled.',
    toastDeliveryDayDisabled: 'Delivery-day alert disabled.',
    toastDeliveryDayNeedFav: 'Preference saved: follow your zone on the home page to receive delivery-day alerts.',
    toastPushTestSent: 'Test notification sent!',

    // Geolocation
    geoTitle: 'Geolocation (GPS)',
    geoStatusOff: 'Off',
    geoStatusDenied: 'Permission blocked',
    geoStatusUnsupported: 'Unsupported',
    geoStatusLocating: 'Locating…',
    geoStatusReady: 'On (ready)',
    geoStatusError: 'GPS error',
    geoStatusOutOfArea: 'Outside area',
    geoStatusInArea: 'In Raffadali',
    geoDescOff:
      'Off by default: enable only when you are at your supply address in Raffadali, to prevent out-of-area detection.',
    geoDescOn:
      'On demand: tap “Detect location” only when you are at your street in Raffadali.',
    geoDescUnsupported:
      'This browser or device does not support geolocation. Use the search bar to find your street.',
    geoBtnEnable: 'Enable GPS',
    geoBtnDisable: 'Disable',
    geoBtnDetect: 'Detect location',
    geoBtnRefresh: 'Update location',
    geoBtnWait: 'Please wait…',
    geoBtnUnavailable: 'Unavailable',
    geoLocatingText: 'Detecting GPS position (on your request only)…',
    geoOutOfAreaTitle: 'Location is outside Raffadali',
    geoOutOfAreaDetailMunicipality: 'Detected town: {place} (~{km} km from Raffadali)',
    geoOutOfAreaDetailDistance: 'Estimated distance: about {km} km from Raffadali center',
    geoOutOfAreaBody:
      '{detail}. Your search and zones were not changed: use the search bar to find your supply street.',
    geoDetectedTitle: 'Detected location: {street}{accuracy}',
    geoMatchedBody: 'Matched zone: {zone} ({matchedStreet}).',
    geoShowZoneBtn: 'Show {zone}',
    geoNoDirectMatchBody:
      'No direct match in the sheet for this street: search manually to see nearby suggestions.',
    geoSearchStreetBtn: 'Search “{street}”',
    geoInAreaNoStreetTitle: 'You are in the Raffadali area{accuracy}',
    geoInAreaNoStreetBody:
      'Could not resolve the exact street name (offline or unmapped street). Use the search bar instead.',
    geoErrDenied: 'Location permission denied by the browser. You can re-enable it in site settings.',
    geoErrUnavailable: 'GPS signal unavailable right now. Try outdoors or use manual search.',
    geoErrTimeout: 'Location request timed out. Please try again.',
    geoErrUnknown: 'Unable to detect your location right now.',

    // Install status card (Settings)
    installCardTitle: 'App Installation',
    installBadgeInstalled: 'Installed',
    installBadgeReady: 'Ready to install',
    installBadgeIos: 'Add to Home',
    installBadgeMac: 'Add to Dock',
    installBadgeBrowser: 'Browser mode',
    installDescInstalled:
      'You are already using the installed standalone app on this device. It also works offline.',
    installDescReady:
      'Install the app on this device to launch it in its own standalone window without browser bars.',
    installDescIos:
      'On iPhone and iPad, tap Share (□↑) in the browser bar and choose “Add to Home Screen” to install the app and enable notifications.',
    installDescMacSafari:
      'On Mac with Safari, open File → “Add to Dock” (or Share → Add to Dock) to install it as a standalone app.',
    installDescManual:
      'To install on PC or Android tablet, open your browser menu (⋮) and choose “Install app” or “Add to Home screen”.',

    // Sheet Status & Recovery
    sheetStatusTitle: 'Google Sheet Connection',
    sheetStatusDemo: 'Demo Mode',
    sheetStatusLive: 'Connected',
    sheetStatusOffline: 'Saved copy (offline)',
    sheetStatusError: 'Unreachable',
    sheetStatusDescDemo:
      'The app is using local demo data because APPS_SCRIPT_URL is not yet configured in js/config.js.',
    sheetStatusDescLive:
      'Connected to the official Google Sheet. Last sync: {time}.',
    sheetStatusDescOffline:
      'The Google Sheet could not be reached on the last attempt: showing your saved copy from {time}.',
    sheetStatusDescError:
      'Could not read data from the official Google Sheet and no local backup is available.',
    sheetRetryBtn: 'Retry connection',
    sheetOpenOfficialBtn: 'Open official Google Sheet ↗',
    sheetRecoveryTitle: 'Unable to access the official Google Sheet',
    sheetRecoveryIntro:
      'This is usually a temporary connection hiccup or a sheet configuration change. Try these steps in order:',
    sheetRecoveryStep1:
      'Check that Wi-Fi or mobile data is active and tap “Retry connection”.',
    sheetRecoveryStep2:
      'If your internet works, open the official Google Sheet directly using the button below to read the schedule right away.',
    sheetRecoveryStep3:
      'If the Google Sheet opens directly while the app still fails, notify the maintainer to check the Google Apps Script deployment (“Anyone” access) and ensure the tab is still named “SETTIMANALE”.',
    sheetRecoveryDetailLabel: 'Technical detail:',

    // Duplicate instance overlay
    dupTitleAlreadyOpen: 'App already open on this device',
    dupDescAlreadyOpen:
      'Raffadali Water Schedule is already running in another tab or window. To prevent duplicate instances, only one window stays active at a time.',
    dupTitleTakenOver: 'Session moved to another window',
    dupDescTakenOver:
      'You chose to use Raffadali Water Schedule in another tab or window on this device. This instance has been paused.',
    dupBtnUseHere: 'Use this window',
    dupBtnBringBack: 'Bring app back here',
    dupBtnActivating: 'Activating…',
    dupBtnClose: 'Close tab',
    dupTakeoverFailNote:
      'Please close the other open tab first, then tap “Use this window” again.',
    dupCloseManualNote:
      'If your browser does not close this tab automatically, close it manually and switch back to the open window.',

    // Share QR & WhatsApp card (Settings & Footer)
    shareCardTitle: 'Share this app (QR Code)',
    shareCardDesc:
      'Let someone scan this QR Code with another smartphone or tablet camera to open and install the app right away.',
    shareWhatsappBtn: 'Share on WhatsApp',
    shareWhatsappCardDesc:
      'Send the app link to family, friends, and neighbors on WhatsApp with a ready-to-send message.',
    shareWhatsappText:
      'Raffadali Water Schedule — Check water delivery times for your zone in real time (free installable app): {url}',
    shareLinkBtn: 'Share link',
    shareDownloadQrBtn: 'Download QR poster',
    toastLinkCopied: 'App link copied to clipboard!',

    // About Developer, Minimal Permissions & Independence Notice
    aboutHeading: 'Developer, Permissions & Independence',
    aboutAuthorHtml:
      'Developed by <strong>EddiZor</strong> as an independent, free project to make checking water delivery schedules easier.',
    aboutPerm1: 'No permissions are ever requested automatically when opening the app.',
    aboutPerm2:
      'No tracking and no access to contacts or files; GPS geolocation is optional and activates only on your click in Settings.',
    aboutPerm3:
      'Notifications are requested only upon your explicit click in Settings; your favorite zones stay saved locally on your device only.',
    independenceDisclaimerHtml:
      '<strong>Independence notice:</strong> Raffadali Water Schedule is an independent project developed by <strong>EddiZor</strong> for informational purposes only. It has no relationship, affiliation, or connection with water distribution companies/entities (e.g. AICA) nor with the Municipality of Raffadali.',

    // Version & Updates
    versionCardTitle: 'App Version',
    versionUpToDate: 'You are using the latest version ({version}).',
    versionChecking: 'Checking for updates…',
    versionUpdateAvailable: 'New version available: {version}! Tap “Update now” to load it.',
    versionUpdateOffline: 'Cannot check for updates while offline.',
    versionCheckBtn: 'Check for updates',
    versionCheckingBtn: 'Checking…',
    updateBannerTitle: 'New update available ({version})',
    updateBannerTitleGeneric: 'New update available',
    updateBannerDesc: 'Tap “Update now” to load the latest version of the app right away.',
    updateApplyBtn: 'Update now',
    updateApplyingBtn: 'Updating…',
    updateDismissAria: 'Dismiss update notice',
    toastUpToDate: 'App is already up to date ({version}).',
    toastUpdateFound: 'Update found: {version}!',
    toastUpdateCheckOffline: 'You are offline: try again when back online.',

    // Footer & Toasts
    footerNote:
      'Data read from the weekly water distribution schedule of the Municipality of Raffadali.',
    footerOfficialLink: 'Open official Google Sheet ↗',
    footerMeta: 'Installable PWA • Works offline',
    toastOnlineRefresh: 'Connection restored. Updating schedules…',
    toastInstalled: 'App installed on your device!',
    toastDemoRefreshed: 'Demo schedule refreshed.',
    toastLiveRefreshed: 'Schedule updated from the official sheet.',
    toastOfflineFallback: 'Google Sheet unreachable: showing last saved schedule.',
    toastFavAdded: '{name} added to your zones.',
    toastFavRemoved: '{name} removed from your zones.',
    toastGeoDisabled: 'Geolocation disabled.',
    toastGeoUnsupported: 'Geolocation is not supported on this browser.',
    toastLangChanged: 'Language switched to English.'
  }
};

const WEEKDAY_SHORT_BY_LANG = {
  it: {
    domenica: 'Dom',
    lunedì: 'Lun',
    lunedi: 'Lun',
    martedì: 'Mar',
    martedi: 'Mar',
    mercoledì: 'Mer',
    mercoledi: 'Mer',
    giovedì: 'Gio',
    giovedi: 'Gio',
    venerdì: 'Ven',
    venerdi: 'Ven',
    sabato: 'Sab'
  },
  en: {
    domenica: 'Sun',
    lunedì: 'Mon',
    lunedi: 'Mon',
    martedì: 'Tue',
    martedi: 'Tue',
    mercoledì: 'Wed',
    mercoledi: 'Wed',
    giovedì: 'Thu',
    giovedi: 'Thu',
    venerdì: 'Fri',
    venerdi: 'Fri',
    sabato: 'Sat'
  }
};

const WEEKDAY_FULL_EN = {
  domenica: 'Sunday',
  lunedì: 'Monday',
  lunedi: 'Monday',
  martedì: 'Tuesday',
  martedi: 'Tuesday',
  mercoledì: 'Wednesday',
  mercoledi: 'Wednesday',
  giovedì: 'Thursday',
  giovedi: 'Thursday',
  venerdì: 'Friday',
  venerdi: 'Friday',
  sabato: 'Saturday'
};

const MONTH_FULL_EN = {
  gennaio: 'January',
  febbraio: 'February',
  marzo: 'March',
  aprile: 'April',
  maggio: 'May',
  giugno: 'June',
  luglio: 'July',
  agosto: 'August',
  settembre: 'September',
  ottobre: 'October',
  novembre: 'November',
  dicembre: 'December'
};

let currentLang = 'it';

export function getLang() {
  return currentLang;
}

export function loadSavedLang() {
  try {
    const saved = localStorage.getItem(CONFIG.STORAGE_KEYS.LANG);
    if (saved && SUPPORTED_LANGS.includes(saved)) {
      return saved;
    }
  } catch {
    // Default Italian
  }
  return 'it';
}

export function setLang(lang) {
  currentLang = SUPPORTED_LANGS.includes(lang) ? lang : 'it';
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.LANG, currentLang);
  } catch {
    // Ignora errori localStorage
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLang;
  }
  return currentLang;
}

/**
 * Restituisce la stringa tradotta con eventuale sostituzione di segnaposto {key}.
 */
export function t(key, vars = null) {
  const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.it;
  let template = dict[key] ?? TRANSLATIONS.it[key] ?? key;

  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replaceAll(`{${k}}`, String(v ?? ''));
    }
  }
  return template;
}

/**
 * Restituisce l'abbreviazione del giorno della settimana nella lingua attiva
 * partendo dall'etichetta italiana del foglio (es. "giovedì 17 dicembre" -> "Gio" / "Thu").
 */
export function localizeWeekdayShort(rawDay) {
  const key = String(rawDay || '').toLowerCase().trim();
  const map = WEEKDAY_SHORT_BY_LANG[currentLang] || WEEKDAY_SHORT_BY_LANG.it;
  return map[key] || (rawDay ? rawDay.slice(0, 3) : '—');
}

/**
 * Localizza un'etichetta data italiana del foglio (es. "giovedì 17 dicembre")
 * nella lingua attiva ("Giovedì 17 dicembre" in IT, "Thursday 17 December" in EN).
 */
export function localizeDateLabel(label) {
  const raw = String(label || '').trim();
  if (!raw) return '';
  if (currentLang === 'it') {
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  const parts = raw.split(/\s+/);
  if (parts.length >= 3) {
    const dayEn = WEEKDAY_FULL_EN[parts[0].toLowerCase()] || parts[0];
    const num = parts[1];
    const monthEn = MONTH_FULL_EN[parts[2].toLowerCase()] || parts[2];
    return `${dayEn} ${num} ${monthEn}`;
  }
  return raw;
}
