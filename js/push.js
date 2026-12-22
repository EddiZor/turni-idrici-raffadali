/**
 * Turni Idrici Raffadali — Gestione Service Worker & Notifiche (OneSignal v16 + Notifiche Browser/PWA)
 *
 * Architettura anti-conflitto Service Worker:
 * - Se OneSignal è configurato: usa il Service Worker unificato "./OneSignalSDKWorker.js"
 *   sullo scope "./" (che integra sia OneSignal v16 che il precache offline di ./sw.js).
 * - Se OneSignal NON è configurato: registra direttamente "./sw.js" sullo scope "./"
 *   e abilita comunque la richiesta permessi e l'invio notifiche tramite Web Notifications API + Service Worker.
 */

import { CONFIG, isOneSignalConfigured } from './config.js?v=21';

const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';

let oneSignalInstance = null;
let statusListener = null;
let lastNotificationSentAt = 0;
let currentState = {
  status: 'loading', // 'loading' | 'active' | 'inactive' | 'denied' | 'ios_install_required' | 'unsupported'
  mode: 'local', // 'onesignal' | 'local'
  subscribed: false,
  permission: 'default',
  syncedCount: 0
};

/**
 * Rileva se il dispositivo è iOS/iPadOS.
 */
export function isIOSDevice() {
  const ua = window.navigator.userAgent || '';
  const isClassicIOS = /iPad|iPhone|iPod/i.test(ua);
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isClassicIOS || isIPadOS;
}

/**
 * Rileva se la PWA è aperta in modalità standalone (installata su Home).
 */
export function isStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

/**
 * Rileva iOS aperto dentro Safari (non installato su schermata Home).
 */
export function isIOSNonStandalone() {
  return isIOSDevice() && !isStandaloneMode();
}

/**
 * Rileva Safari desktop su macOS (escludendo iOS/iPadOS e altri browser su Mac).
 */
export function isMacSafari() {
  if (isIOSDevice()) {
    return false;
  }
  const ua = window.navigator.userAgent || '';
  const isMac = /Macintosh|Mac OS X/i.test(ua);
  const isSafari =
    /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/i.test(ua);
  return isMac && isSafari;
}

/**
 * Restituisce lo stato corrente del modulo notifiche (sincronizzando in tempo reale il permesso browser in modalità locale).
 */
export function getPushState() {
  if (currentState.mode === 'local' && currentState.status !== 'loading') {
    currentState = {
      ...currentState,
      ...computeLocalNotificationStatus()
    };
  }
  return { ...currentState };
}

function updateState(partial) {
  currentState = { ...currentState, ...partial };
  if (typeof statusListener === 'function') {
    statusListener({ ...currentState });
  }
}

function loadLocalPushEnabled() {
  try {
    return localStorage.getItem(CONFIG.STORAGE_KEYS.LOCAL_PUSH_ENABLED) === '1';
  } catch {
    return false;
  }
}

function saveLocalPushEnabled(enabled) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.LOCAL_PUSH_ENABLED, enabled ? '1' : '0');
  } catch {
    // Ignora errori localStorage
  }
}

/**
 * Calcola lo stato delle notifiche native del browser/PWA (modalità locale).
 */
function computeLocalNotificationStatus() {
  if (isIOSNonStandalone()) {
    return {
      status: 'ios_install_required',
      mode: 'local',
      subscribed: false,
      permission: 'default'
    };
  }

  if (typeof Notification === 'undefined') {
    return {
      status: 'unsupported',
      mode: 'local',
      subscribed: false,
      permission: 'default'
    };
  }

  const permission = Notification.permission;
  if (permission === 'denied') {
    return {
      status: 'denied',
      mode: 'local',
      subscribed: false,
      permission
    };
  }

  const optedIn = permission === 'granted' && loadLocalPushEnabled();
  return {
    status: optedIn ? 'active' : 'inactive',
    mode: 'local',
    subscribed: optedIn,
    permission
  };
}

/**
 * Registra il Service Worker offline standalone (usato quando OneSignal non è configurato).
 */
async function registerStandaloneOfflineWorker() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  try {
    const reg = await navigator.serviceWorker.register('./sw.js', {
      scope: './',
      updateViaCache: 'none'
    });
    reg.update().catch(() => {});
  } catch (err) {
    console.warn('[PWA] Registrazione Service Worker offline non riuscita:', err);
  }
}

/**
 * Rimuove eventuale vecchio sw.js standalone prima di passare a OneSignalSDKWorker.js
 * sullo stesso scope "./", evitando doppie registrazioni o worker obsoleti.
 */
async function cleanupLegacyStandaloneWorker() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) {
      const scriptUrl =
        (reg.active && reg.active.scriptURL) ||
        (reg.installing && reg.installing.scriptURL) ||
        (reg.waiting && reg.waiting.scriptURL) ||
        '';
      if (scriptUrl.endsWith('/sw.js')) {
        await reg.unregister();
      }
    }
  } catch {
    // Non bloccante
  }
}

/**
 * Carica dinamicamente lo script OneSignal Web SDK v16 solo quando configurato.
 */
function loadOneSignalSdkScript() {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${ONESIGNAL_SDK_URL}"]`)) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = ONESIGNAL_SDK_URL;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Impossibile caricare OneSignal SDK v16.'));
    document.head.appendChild(script);
  });
}

/**
 * Legge lo stato attuale di permesso e sottoscrizione da OneSignal v16.
 */
function computeOneSignalStatus(OneSignal) {
  const permission =
    typeof Notification !== 'undefined' ? Notification.permission : 'default';
  const optedIn = Boolean(
    OneSignal?.User?.PushSubscription?.optedIn
  );
  const subId = OneSignal?.User?.PushSubscription?.id;

  if (permission === 'denied') {
    return {
      status: 'denied',
      mode: 'onesignal',
      subscribed: false,
      permission
    };
  }

  if (permission === 'granted' && optedIn) {
    return {
      status: 'active',
      mode: 'onesignal',
      subscribed: true,
      permission,
      subscriptionId: subId || null
    };
  }

  return {
    status: 'inactive',
    mode: 'onesignal',
    subscribed: false,
    permission
  };
}

/**
 * Inizializza Service Worker e notifiche (OneSignal v16 se configurato, altrimenti Web Notifications PWA).
 *
 * @param {{ onStatusChange?: Function, initialTagKeys?: string[] }} options
 */
export async function initPushAndServiceWorker({
  onStatusChange,
  initialTagKeys = []
} = {}) {
  statusListener = onStatusChange || null;

  // Caso 1: iOS Safari fuori dalla modalità Home Screen -> le notifiche richiedono installazione PWA
  if (isIOSNonStandalone()) {
    await registerStandaloneOfflineWorker();
    updateState({
      status: 'ios_install_required',
      mode: isOneSignalConfigured() ? 'onesignal' : 'local',
      subscribed: false,
      permission: 'default',
      syncedCount: initialTagKeys.length
    });
    return;
  }

  // Caso 2: OneSignal non configurato -> registra sw.js e usa Web Notifications API nativa
  if (!isOneSignalConfigured()) {
    await registerStandaloneOfflineWorker();
    updateState({
      ...computeLocalNotificationStatus(),
      syncedCount: initialTagKeys.length
    });
    return;
  }

  // Caso 3: Browser senza supporto Service Worker / Push / Notification
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof Notification === 'undefined'
  ) {
    await registerStandaloneOfflineWorker();
    updateState({
      status: 'unsupported',
      mode: 'onesignal',
      subscribed: false,
      permission: 'default'
    });
    return;
  }

  // Caso 4: OneSignal configurato e browser compatibile -> usa Service Worker unificato
  updateState({ status: 'loading', mode: 'onesignal' });

  try {
    await cleanupLegacyStandaloneWorker();
    await loadOneSignalSdkScript();

    window.OneSignalDeferred = window.OneSignalDeferred || [];

    await new Promise((resolve) => {
      window.OneSignalDeferred.push(async (OneSignal) => {
        try {
          const basePath = new URL('./', window.location.href).pathname;
          const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
          const swPath = `${normalizedBase.replace(/^\//, '')}OneSignalSDKWorker.js`;

          await OneSignal.init({
            appId: CONFIG.ONESIGNAL_APP_ID,
            serviceWorkerPath: swPath,
            serviceWorkerParam: { scope: normalizedBase },
            allowLocalhostAsSecureOrigin: true,
            notifyButton: { enable: false }
          });

          oneSignalInstance = OneSignal;
          const next = computeOneSignalStatus(OneSignal);
          updateState(next);

          // Ascolta variazioni di permesso e sottoscrizione in tempo reale
          OneSignal.User.PushSubscription.addEventListener('change', () => {
            updateState(computeOneSignalStatus(OneSignal));
          });

          OneSignal.Notifications.addEventListener('permissionChange', () => {
            updateState(computeOneSignalStatus(OneSignal));
          });

          if (typeof OneSignal.Notifications.addEventListener === 'function') {
            OneSignal.Notifications.addEventListener('click', () => {
              clearAppNotificationBadge({ closeActiveNotifications: true });
            });
            OneSignal.Notifications.addEventListener('foregroundWillDisplay', () => {
              lastNotificationSentAt = Date.now();
              setAppNotificationBadge(1);
            });
          }

          // Se già attivo, allinea subito i tag delle zone preferite
          if (next.subscribed && initialTagKeys.length > 0) {
            await syncZoneTags(initialTagKeys);
          }
        } catch (initErr) {
          console.warn('[Push] Errore inizializzazione OneSignal, fallback a notifiche locali + SW offline:', initErr);
          await registerStandaloneOfflineWorker();
          updateState({
            ...computeLocalNotificationStatus(),
            syncedCount: initialTagKeys.length
          });
        } finally {
          resolve();
        }
      });
    });
  } catch (err) {
    console.warn('[Push] Impossibile caricare OneSignal, fallback a notifiche locali + SW offline:', err);
    await registerStandaloneOfflineWorker();
    updateState({
      ...computeLocalNotificationStatus(),
      syncedCount: initialTagKeys.length
    });
  }
}

/**
 * Attiva o disattiva le notifiche per il dispositivo corrente (richiede permesso solo su clic esplicito).
 *
 * @param {string[]} favoriteTagKeys Elenco tagKey preferiti (es. ["zone_ZONA_8"])
 * @returns {Promise<{ ok: boolean, status: string, message: string }>}
 */
export async function togglePushNotifications(favoriteTagKeys = []) {
  if (isIOSNonStandalone()) {
    return {
      ok: false,
      status: 'ios_install_required',
      message: 'Su iPhone/iPad aggiungi prima l’app alla schermata Home.'
    };
  }

  // Modalità OneSignal v16 (se configurato e inizializzato)
  if (isOneSignalConfigured() && oneSignalInstance) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      updateState({ status: 'denied', subscribed: false, permission: 'denied' });
      return {
        ok: false,
        status: 'denied',
        message: 'Permesso notifiche bloccato dal browser.'
      };
    }

    try {
      if (currentState.subscribed) {
        await oneSignalInstance.User.PushSubscription.optOut();
        const next = computeOneSignalStatus(oneSignalInstance);
        updateState(next);
        return {
          ok: true,
          status: next.status,
          message: 'Notifiche push disattivate su questo dispositivo.'
        };
      }

      if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        await oneSignalInstance.Notifications.requestPermission();
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        updateState({ status: 'denied', subscribed: false, permission: 'denied' });
        return {
          ok: false,
          status: 'denied',
          message: 'Permesso notifiche negato. Puoi riattivarlo dalle impostazioni del browser.'
        };
      }

      await oneSignalInstance.User.PushSubscription.optIn();
      const next = computeOneSignalStatus(oneSignalInstance);
      updateState(next);

      if (next.subscribed) {
        await syncZoneTags(favoriteTagKeys);
        return {
          ok: true,
          status: next.status,
          message:
            favoriteTagKeys.length > 0
              ? 'Notifiche attivate e sincronizzate con le tue zone preferite.'
              : 'Notifiche attivate. Aggiungi una o più zone preferite per ricevere gli avvisi.'
        };
      }

      return {
        ok: false,
        status: next.status,
        message: 'Attivazione notifiche non completata.'
      };
    } catch (err) {
      console.warn('[Push] Errore durante toggle notifiche OneSignal:', err);
      return {
        ok: false,
        status: currentState.status,
        message: 'Impossibile aggiornare lo stato delle notifiche. Riprova.'
      };
    }
  }

  // Modalità Web Notifications API nativa (browser/PWA)
  if (typeof Notification === 'undefined') {
    updateState({ status: 'unsupported', mode: 'local', subscribed: false, permission: 'default' });
    return {
      ok: false,
      status: 'unsupported',
      message: 'Questo browser non supporta le notifiche.'
    };
  }

  if (Notification.permission === 'denied') {
    saveLocalPushEnabled(false);
    updateState({ status: 'denied', mode: 'local', subscribed: false, permission: 'denied' });
    return {
      ok: false,
      status: 'denied',
      message: 'Permesso notifiche bloccato dal browser.'
    };
  }

  if (currentState.subscribed) {
    saveLocalPushEnabled(false);
    const next = computeLocalNotificationStatus();
    updateState({ ...next, syncedCount: favoriteTagKeys.length });
    return {
      ok: true,
      status: next.status,
      message: 'Notifiche disattivate su questo dispositivo.'
    };
  }

  try {
    let permission = Notification.permission;
    if (permission !== 'granted') {
      permission = await Notification.requestPermission();
    }

    if (permission === 'denied') {
      saveLocalPushEnabled(false);
      updateState({ status: 'denied', mode: 'local', subscribed: false, permission: 'denied' });
      return {
        ok: false,
        status: 'denied',
        message: 'Permesso notifiche negato. Puoi riattivarlo dalle impostazioni del browser.'
      };
    }

    if (permission === 'granted') {
      saveLocalPushEnabled(true);
      const next = computeLocalNotificationStatus();
      updateState({ ...next, syncedCount: favoriteTagKeys.length });
      return {
        ok: true,
        status: next.status,
        message:
          favoriteTagKeys.length > 0
            ? 'Notifiche attivate per le tue zone preferite.'
            : 'Notifiche attivate! Puoi inviare una notifica di prova o seguire una zona.'
      };
    }

    const next = computeLocalNotificationStatus();
    updateState(next);
    return {
      ok: false,
      status: next.status,
      message: 'Richiesta permessi notifiche annullata.'
    };
  } catch (err) {
    console.warn('[Push] Errore richiesta permesso notifiche:', err);
    return {
      ok: false,
      status: currentState.status,
      message: 'Impossibile richiedere il permesso notifiche su questo dispositivo.'
    };
  }
}

/**
 * Restituisce il timestamp (ms) dell'ultima notifica inviata in questa sessione.
 */
export function getLastNotificationSentAt() {
  return lastNotificationSentAt;
}

function saveUnreadBadgeCount(count) {
  try {
    const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
    localStorage.setItem(CONFIG.STORAGE_KEYS.UNREAD_BADGE_COUNT, String(safe));
  } catch {
    // Ignora errori localStorage
  }
}

async function getActiveServiceWorkerRegistration() {
  if (!('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration('./');
    if (reg && reg.active) {
      return reg;
    }

    const readyReg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(reg || null), 2500))
    ]);
    return readyReg || reg || null;
  } catch {
    return null;
  }
}

/**
 * Imposta il pallino/badge rosso sull'icona dell'app in schermata Home / Dock / Taskbar.
 * - Su iOS/iPadOS Safari passa un intero >= 1 (requisito WebKit per mostrare il badge rosso).
 * - Sugli altri OS/browser che supportano la Badging API imposta lo stato "flag" (pallino).
 * - Su Android (Chrome WebAPK / Samsung One UI) il pallino sull'icona Home viene mostrato
 *   automaticamente dal sistema operativo finché la notifica del Service Worker resta attiva.
 *
 * @param {number} [count=1]
 */
export async function setAppNotificationBadge(count = 1) {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
  saveUnreadBadgeCount(safeCount);

  if (typeof navigator !== 'undefined' && typeof navigator.setAppBadge === 'function') {
    try {
      if (isIOSDevice()) {
        await navigator.setAppBadge(safeCount);
      } else {
        await navigator.setAppBadge();
      }
    } catch {
      // Non bloccante
    }
  }

  try {
    const reg = await getActiveServiceWorkerRegistration();
    const worker = reg && (reg.active || reg.waiting || reg.installing);
    if (worker && typeof worker.postMessage === 'function') {
      worker.postMessage({ type: 'SET_APP_BADGE', count: safeCount });
    }
  } catch {
    // Non bloccante
  }
}

/**
 * Rimuove il pallino/badge rosso dall'icona dell'app e, se richiesto, chiude le notifiche
 * attive nella tendina del dispositivo (necessario anche su Android WebAPK per rimuovere il pallino).
 *
 * @param {{ closeActiveNotifications?: boolean }} [options]
 */
export async function clearAppNotificationBadge({ closeActiveNotifications = false } = {}) {
  saveUnreadBadgeCount(0);

  if (typeof navigator !== 'undefined' && typeof navigator.clearAppBadge === 'function') {
    try {
      await navigator.clearAppBadge();
    } catch {
      // Non bloccante
    }
  }

  try {
    const reg = await getActiveServiceWorkerRegistration();
    if (reg) {
      if (closeActiveNotifications && typeof reg.getNotifications === 'function') {
        const active = await reg.getNotifications();
        for (const notification of active) {
          notification.close();
        }
      }
      const worker = reg.active || reg.waiting || reg.installing;
      if (worker && typeof worker.postMessage === 'function') {
        worker.postMessage({
          type: 'CLEAR_APP_BADGE',
          closeNotifications: Boolean(closeActiveNotifications)
        });
      }
    }
  } catch {
    // Non bloccante
  }
}

/**
 * Invia una notifica sul dispositivo corrente (via Service Worker o Notification API)
 * e attiva il badge/pallino di notifica sull'icona dell'app in schermata Home.
 *
 * @param {{ title: string, body: string, tag?: string }} payload
 * @returns {Promise<{ ok: boolean, message?: string }>}
 */
export async function sendDeviceNotification({
  title,
  body,
  tag = 'turni-idrici-raffadali'
} = {}) {
  if (typeof Notification === 'undefined') {
    return {
      ok: false,
      message: 'Questo browser non supporta le notifiche.'
    };
  }

  if (Notification.permission !== 'granted') {
    return {
      ok: false,
      message: 'Attiva prima il permesso notifiche su questo dispositivo.'
    };
  }

  const options = {
    body: body || '',
    icon: './assets/icons/icon-192.png',
    badge: './assets/icons/icon-192.png',
    tag,
    renotify: true,
    data: { url: './' }
  };

  try {
    const reg = await getActiveServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title || 'Turni Idrici Raffadali', options);
      lastNotificationSentAt = Date.now();

      let activeCount = 1;
      if (typeof reg.getNotifications === 'function') {
        try {
          const active = await reg.getNotifications();
          activeCount = Math.max(1, active ? active.length : 1);
        } catch {
          activeCount = 1;
        }
      }

      await setAppNotificationBadge(activeCount);
      return { ok: true };
    }

    // Fallback diretto se il Service Worker non è ancora attivo
    new Notification(title || 'Turni Idrici Raffadali', options);
    lastNotificationSentAt = Date.now();
    await setAppNotificationBadge(1);
    return { ok: true };
  } catch (err) {
    console.warn('[Push] Errore invio notifica sul dispositivo:', err);
    return {
      ok: false,
      message: 'Impossibile inviare la notifica in questo momento.'
    };
  }
}

/**
 * Sincronizza automaticamente i tag OneSignal (es. zone_ZONA_8: "true")
 * aggiungendo le nuove zone preferite e rimuovendo quelle tolte dai preferiti.
 *
 * @param {string[]} activeTagKeys Elenco completo dei tagKey attualmente nei preferiti
 */
export async function syncZoneTags(activeTagKeys = []) {
  const uniqueActive = Array.from(new Set(activeTagKeys.filter(Boolean)));
  const prevSynced = readPreviouslySyncedTags();

  const toAdd = {};
  for (const key of uniqueActive) {
    toAdd[key] = 'true';
  }

  const toRemove = prevSynced.filter((key) => !uniqueActive.includes(key));

  // Se OneSignal non è attivo/configurato, aggiorna solo il conteggio locale
  if (!oneSignalInstance || !isOneSignalConfigured()) {
    updateState({ syncedCount: uniqueActive.length });
    return false;
  }

  try {
    if (Object.keys(toAdd).length > 0) {
      await oneSignalInstance.User.addTags(toAdd);
    }
    if (toRemove.length > 0) {
      await oneSignalInstance.User.removeTags(toRemove);
    }

    writePreviouslySyncedTags(uniqueActive);
    updateState({ syncedCount: uniqueActive.length });
    return true;
  } catch (err) {
    console.warn('[Push] Sincronizzazione tag OneSignal non riuscita:', err);
    return false;
  }
}

function readPreviouslySyncedTags() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.SYNCED_TAGS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePreviouslySyncedTags(tags) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.SYNCED_TAGS, JSON.stringify(tags));
  } catch {
    // Ignora errori quota localStorage
  }
}
