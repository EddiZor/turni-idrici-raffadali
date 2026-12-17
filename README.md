# Turni Idrici Raffadali (PWA)

Progressive Web App (PWA) mobile-first, leggera e senza framework per consultare i turni settimanali di erogazione idrica del **Comune di Raffadali**, trovare in un istante la propria zona cercando il nome della via e ricevere **notifiche push automatiche** non appena sul foglio Google ufficiale viene inserito o modificato un orario.

- **Installabile in un tocco** su Android (Chrome) e iOS (Safari 16.4+ → *Aggiungi alla schermata Home*), senza Play Store.
- **Zero login**: le zone preferite restano salvate nel browser (`localStorage`) e vengono sincronizzate automaticamente come tag su OneSignal (`zone_ZONA_8: "true"`).
- **Funziona anche offline**: precache completo tramite Service Worker e salvataggio locale dell'ultimo calendario valido.
- **Pronta per GitHub Pages e Capacitor**: usa esclusivamente percorsi relativi (`./...`), HTML5, CSS3 e Vanilla JavaScript ES6+ senza build obbligatori.

---

## Struttura del repository

```text
├── index.html                  # App shell mobile-first con meta tag PWA/iOS
├── manifest.json               # Web App Manifest (standalone, icone any + maskable)
├── sw.js                       # Service Worker offline (precache + network-first HTML)
├── OneSignalSDKWorker.js       # Service Worker unificato (OneSignal v16 + ./sw.js)
├── css/
│   └── style.css               # Tema scuro ad alto contrasto + toggle tema chiaro
├── js/
│   ├── config.js               # Parametri di configurazione (3 valori da compilare)
│   ├── mock-data.js            # Dati demo realistici per test immediato in locale
│   ├── search.js               # Ricerca tollerante (errori, spaziature F16/B 12, intervalli, suggerimenti)
│   ├── push.js                 # Gestione OneSignal v16, tag zone e fallback SW offline
│   └── app.js                  # Ricerca vie, preferiti, prossimo turno, cache offline
├── assets/
│   └── icons/
│       ├── icon.svg            # Icona sorgente vettoriale (goccia d'acqua)
│       ├── icon-192.png        # Icona PWA 192x192 (any & maskable)
│       └── icon-512.png        # Icona PWA 512x512 (any & maskable)
├── backend/
│   └── Code.gs                 # Google Apps Script autonomo (API JSON + trigger push)
├── .gitignore
└── README.md
```

---

## Test immediato in locale (Modalità Demo)

Puoi provare l'intera PWA fin da subito, **prima ancora** di configurare Google Apps Script o OneSignal.
Grazie a `DEMO_MODE_IF_UNCONFIGURED: true` in `js/config.js`, finché `APPS_SCRIPT_URL` contiene il placeholder l'app carica automaticamente `js/mock-data.js` (15 zone realistiche di Raffadali, inclusi esempi di rinvio/guasto) e registra `sw.js` per l'offline.

Avvia un piccolo server HTTP locale dalla cartella del repository:

```bash
# Con Python 3
python3 -m http.server 8080

# Oppure con Node.js
npx serve .
```

Apri poi `http://localhost:8080` dal browser.

---

## Guida passo-passo per andare online

### (a) Deploy di `backend/Code.gs` come Web App + Trigger temporizzato

1. Apri [Google Apps Script](https://script.google.com/) con un account Google che abbia accesso almeno in **sola lettura** al foglio ufficiale dei turni.
2. Fai clic su **Nuovo progetto** e rinominalo, ad esempio, `Turni Idrici Raffadali Backend`.
3. Cancella il codice predefinito di `Codice.gs` e incolla tutto il contenuto del file `backend/Code.gs`.
4. Nel blocco `CONFIG` in cima al file compila:
   - `SHEET_ID`: l'ID del foglio Google ufficiale (la stringa tra `/d/` e `/edit` nell'URL del foglio).
   - `SHEET_NAME`: lascia `'SETTIMANALE'` (o il nome esatto della scheda).
   - `ONESIGNAL_APP_ID`: App ID ottenuto al punto (b).
   - `ONESIGNAL_REST_API_KEY`: REST API Key (App API Key) ottenuta al punto (b).
   - `PWA_URL`: l'URL finale della tua GitHub Pages (es. `https://tuoutente.github.io/turni-idrici-raffadali/`).
   - `NOTIFICA_AL_PRIMO_AVVIO`: lascia `false` per evitare invii di massa alla prima esecuzione.
5. Salva (`Ctrl+S`), seleziona **`testLetturaFoglio`** dal menu a tendina delle funzioni e premi **Esegui**:
   - Autorizza i permessi richiesti da Google (lettura fogli e chiamate HTTP esterne).
   - Controlla il registro di esecuzione: dovresti vedere le date della settimana e le zone normalizzate (con le righe ripetute `COMUNE DI RAFFADALI` saltate automaticamente).
6. **Pubblica come Web App**:
   - Fai clic in alto a destra su **Esegui il deployment → Nuovo deployment**.
   - Tipo: **App web**.
   - **Esegui come**: *Me* (il tuo account).
   - **Chi ha accesso**: *Chiunque* (necessario perché la PWA legge il JSON senza login).
   - Premi **Esegui il deployment** e copia l'**URL dell'app web** (termina con `/exec`).
   > Nota: ogni volta che modifichi `Code.gs` in futuro, aggiorna il deployment da **Gestisci deployment → Modifica → Nuova versione** per mantenere invariato lo stesso URL `/exec`.
7. **Configura il trigger temporizzato per le notifiche automatiche**:
   - Prima di attivare il trigger, esegui manualmente una volta `controllaTurniErogazione` per inizializzare la memoria delle zone senza inviare notifiche (`NOTIFICA_AL_PRIMO_AVVIO: false`).
   - Nel menu laterale sinistro di Apps Script apri **Attivatori** (icona sveglia) → **Aggiungi attivatore**.
   - Funzione da eseguire: `controllaTurniErogazione`.
   - Origine evento: **Basato sull'orario**.
   - Tipo di timer: **Timer per minuti** → **Ogni 30 minuti** (oppure **Timer per ore → Ogni ora**).
   - Salva l'attivatore.

> **Funzioni utili per test manuali in `Code.gs`**:
> - `testLetturaFoglio()`: verifica il parsing della scheda `SETTIMANALE`.
> - `testInvioPushZona('zone_ZONA_8')`: invia una notifica di prova ai dispositivi iscritti alla Zona 8.
> - `resettaMemoriaNotifiche()`: azzera le chiavi `STATE_*` salvate in `PropertiesService`.

---

### (b) Configurazione gratuita OneSignal Web Push su GitHub Pages

1. Crea un account gratuito su [OneSignal](https://onesignal.com/) e fai clic su **New App / Website**.
2. Scegli come piattaforma **Web** e seleziona **Custom Code**.
3. Compila i dettagli del sito:
   - **Site Name**: `Turni Idrici Raffadali`
   - **Site URL**: `https://<tuo-utente>.github.io` (senza sottocartella, come richiesto da OneSignal).
   - **Auto Resubscribe**: attivo.
   - **Default Notification Icon URL**: `https://<tuo-utente>.github.io/<nome-repo>/assets/icons/icon-192.png`.
4. **Impostazione CRITICA per GitHub Pages (sottocartella)**:
   - Apri la sezione **Advanced → Service Workers** (o *Customize Service Worker Paths*) nella configurazione Web Push di OneSignal:
   - **Path to service worker files**: `/<nome-repo>/`
   - **Main service worker filename**: `OneSignalSDKWorker.js`
   - **Service worker registration scope**: `/<nome-repo>/`
   - Salva la configurazione.
5. Vai in **Settings → Keys & IDs** nella dashboard OneSignal e copia:
   - **OneSignal App ID** (pubblico: va sia in `backend/Code.gs` sia in `js/config.js`).
   - **REST API Key / App API Key** (segreta: va **SOLO** in `backend/Code.gs`, **mai** nei file pubblici del frontend!).

---

### (c) Compilazione dei 3 valori in `js/config.js`

Apri [js/config.js](./js/config.js) e sostituisci i 3 placeholder:

```js
export const CONFIG = {
  // 1) URL Web App Google Apps Script copiato al passo (a)
  APPS_SCRIPT_URL: 'https://script.google.com/macros/s/TUO_DEPLOYMENT_ID/exec',

  // 2) OneSignal App ID copiato al passo (b)
  ONESIGNAL_APP_ID: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',

  // 3) Link pubblico (opzionale) al foglio Google ufficiale mostrato nel footer
  OFFICIAL_SHEET_URL: 'https://docs.google.com/spreadsheets/d/TUO_SHEET_ID/view',

  DEMO_MODE_IF_UNCONFIGURED: true,
  ...
};
```

> **Sicurezza**: non inserire mai `ONESIGNAL_REST_API_KEY` nei file della PWA. La chiave REST resta al sicuro esclusivamente dentro Google Apps Script.

---

### (d) Attivazione di GitHub Pages

1. Crea un nuovo repository su GitHub (es. `turni-idrici-raffadali`) e carica i file di questo progetto sul branch `main`:
   ```bash
   git add .
   git commit -m "Prima versione PWA Turni Idrici Raffadali"
   git branch -M main
   git remote add origin https://github.com/<tuo-utente>/<nome-repo>.git
   git push -u origin main
   ```
2. Su GitHub apri **Settings → Pages**.
3. In **Build and deployment → Source** seleziona **Deploy from a branch**.
4. Seleziona branch **`main`** e cartella **`/ (root)`**, quindi premi **Save**.
5. Dopo circa 1 minuto la PWA sarà online su:
   `https://<tuo-utente>.github.io/<nome-repo>/`
6. Verifica da smartphone:
   - **Android (Chrome)**: apri il link, tocca **Installa App**, seleziona la tua zona e premi **Attiva notifiche**.
   - **iPhone / iPad (Safari 16.4+)**: apri il link, tocca **Condividi → Aggiungi alla schermata Home**, apri l'app dall'icona sulla Home e premi **Attiva notifiche**.

---

## Nota su futuro packaging Android (`.apk`) con Capacitor

Poiché l'app non usa percorsi assoluti `/` né dipendenze di build, è già predisposta per essere impacchettata con Capacitor impostando `"webDir": "."` (escludendo `backend/` dal bundle mobile) e sostituendo/affiancando in futuro il plugin nativo OneSignal se desiderato.
