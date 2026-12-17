/**
 * Turni Idrici Raffadali — Logica principale PWA (Vanilla ES6+)
 *
 * Gestisce:
 * - Caricamento dati da Google Apps Script con cache offline in localStorage e Modalità Demo.
 * - Ricerca istantanea per nome zona o via con evidenziazione sicura delle corrispondenze.
 * - Preferiti salvati in localStorage + sincronizzazione automatica tag OneSignal.
 * - Calcolo del prossimo turno (oggi, domani, prossimi giorni, avvisi/rinvii).
 * - Banner installazione PWA (Android beforeinstallprompt e guida iOS Safari).
 * - Toggle tema scuro/chiaro persistente.
 */

import {
  CONFIG,
  isAppsScriptConfigured,
  isOfficialSheetConfigured
} from './config.js?v=4';
import { getMockScheduleData } from './mock-data.js?v=4';
import { buildSearchIndex, searchZones } from './search.js?v=4';
import { initSingleInstanceGuard } from './single-instance.js?v=4';
import {
  detectCurrentLocation,
  isGeolocationSupported,
  loadGeolocationEnabled,
  saveGeolocationEnabled
} from './geolocation.js?v=4';
import {
  getPushState,
  initPushAndServiceWorker,
  isIOSNonStandalone,
  isStandaloneMode,
  syncZoneTags,
  togglePushNotifications
} from './push.js?v=4';

const ITALIAN_MONTH_MAP = {
  gennaio: 0,
  febbraio: 1,
  marzo: 2,
  aprile: 3,
  maggio: 4,
  giugno: 5,
  luglio: 6,
  agosto: 7,
  settembre: 8,
  ottobre: 9,
  novembre: 10,
  dicembre: 11
};

const WEEKDAY_SHORT_MAP = {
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
};

const appState = {
  hasBooted: false,
  instanceGuard: null,
  schedule: null,
  searchIndex: [],
  sourceMode: 'loading', // 'live' | 'demo' | 'offline-cache' | 'error'
  cachedAt: null,
  favorites: [],
  searchQuery: '',
  hideSuggestionsForQuery: '',
  deferredInstallPrompt: null,
  isRefreshing: false,
  geo: {
    supported: false,
    enabled: false,
    isLocating: false,
    lastResult: null
  }
};

const dom = {};
let toastTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
  cacheDomElements();
  initTheme();
  bindDuplicateOverlayEvents();

  appState.instanceGuard = await initSingleInstanceGuard({
    storageKey: CONFIG.STORAGE_KEYS.SINGLE_INSTANCE,
    onBlocked: (reason) => {
      showDuplicateInstanceOverlay(reason);
    },
    onActivated: () => {
      hideDuplicateInstanceOverlay();
      bootActiveApp();
    }
  });

  if (appState.instanceGuard.isActive) {
    hideDuplicateInstanceOverlay();
    bootActiveApp();
  }
});

function bootActiveApp() {
  if (appState.hasBooted) {
    // Riattivazione dopo trasferimento: aggiorna dati se già inizializzata
    loadScheduleData();
    return;
  }

  appState.hasBooted = true;
  appState.favorites = loadFavorites();

  bindEvents();
  initGeolocationUI();
  setupInstallGuidance();
  setupOfficialSheetLink();

  // Avvia caricamento dati e inizializzazione SW/Push in parallelo
  loadScheduleData();
  initPushAndServiceWorker({
    onStatusChange: renderPushControls,
    initialTagKeys: getFavoriteTagKeys()
  });
}

/* ============================================================================
 * INIZIALIZZAZIONE DOM & EVENTI
 * ========================================================================== */

function cacheDomElements() {
  dom.appShell = document.querySelector('.app-shell');

  dom.duplicateOverlay = document.getElementById('duplicate-instance-overlay');
  dom.duplicateTitle = document.getElementById('duplicate-overlay-title');
  dom.duplicateDesc = document.getElementById('duplicate-overlay-desc');
  dom.duplicateNote = document.getElementById('duplicate-overlay-note');
  dom.duplicateTakeoverBtn = document.getElementById('duplicate-takeover-btn');
  dom.duplicateCloseBtn = document.getElementById('duplicate-close-btn');

  dom.themeToggleBtn = document.getElementById('theme-toggle-btn');
  dom.refreshBtn = document.getElementById('refresh-btn');
  dom.installBtn = document.getElementById('install-app-btn');

  dom.statusBanner = document.getElementById('status-banner');
  dom.statusBannerText = document.getElementById('status-banner-text');

  dom.iosBanner = document.getElementById('ios-install-banner');
  dom.iosBannerClose = document.getElementById('ios-banner-close');

  dom.pushCard = document.getElementById('push-card');
  dom.pushStatusBadge = document.getElementById('push-status-badge');
  dom.pushDescription = document.getElementById('push-description');
  dom.pushToggleBtn = document.getElementById('push-toggle-btn');
  dom.pushDeniedGuide = document.getElementById('push-denied-guide');

  dom.geoCard = document.getElementById('geo-card');
  dom.geoStatusBadge = document.getElementById('geo-status-badge');
  dom.geoDescription = document.getElementById('geo-description');
  dom.geoToggleBtn = document.getElementById('geo-toggle-btn');
  dom.geoDetectBtn = document.getElementById('geo-detect-btn');
  dom.geoResult = document.getElementById('geo-result');

  dom.favoritesCount = document.getElementById('favorites-count');
  dom.favoritesContainer = document.getElementById('favorites-container');

  dom.searchInput = document.getElementById('search-input');
  dom.searchClearBtn = document.getElementById('search-clear-btn');
  dom.searchHint = document.getElementById('search-hint');
  dom.searchSuggestions = document.getElementById('search-suggestions');
  dom.zonesCount = document.getElementById('zones-count');
  dom.zonesContainer = document.getElementById('zones-container');

  dom.lastUpdateLabel = document.getElementById('last-update-label');
  dom.officialSheetLink = document.getElementById('official-sheet-link');
  dom.toast = document.getElementById('toast');
}

function bindDuplicateOverlayEvents() {
  if (dom.duplicateTakeoverBtn) {
    dom.duplicateTakeoverBtn.addEventListener('click', async () => {
      if (!appState.instanceGuard) return;
      dom.duplicateTakeoverBtn.disabled = true;
      dom.duplicateTakeoverBtn.textContent = 'Attivazione…';
      const ok = await appState.instanceGuard.takeover();
      dom.duplicateTakeoverBtn.disabled = false;
      dom.duplicateTakeoverBtn.textContent = 'Usa questa finestra';
      if (!ok && dom.duplicateNote) {
        dom.duplicateNote.textContent =
          'Chiudi l’altra scheda già aperta e poi premi di nuovo «Usa questa finestra».';
        dom.duplicateNote.hidden = false;
      }
    });
  }

  if (dom.duplicateCloseBtn) {
    dom.duplicateCloseBtn.addEventListener('click', () => {
      window.close();
      // I browser spesso impediscono window.close() sulle schede aperte manualmente
      if (dom.duplicateNote) {
        dom.duplicateNote.textContent =
          'Se il browser non chiude automaticamente la scheda, chiudila manualmente e torna alla finestra già aperta.';
        dom.duplicateNote.hidden = false;
      }
    });
  }
}

function showDuplicateInstanceOverlay(reason) {
  if (!dom.duplicateOverlay) return;

  if (reason === 'taken_over') {
    dom.duplicateTitle.textContent = 'Sessione trasferita in un’altra finestra';
    dom.duplicateDesc.textContent =
      'Hai scelto di usare Turni Idrici Raffadali in un’altra scheda o finestra su questo dispositivo. Questa istanza è stata messa in pausa.';
    dom.duplicateTakeoverBtn.textContent = 'Riporta qui l’app';
  } else {
    dom.duplicateTitle.textContent = 'App già aperta su questo dispositivo';
    dom.duplicateDesc.textContent =
      'Turni Idrici Raffadali è già in esecuzione in un’altra scheda o finestra. Per evitare doppie esecuzioni, l’app resta attiva in una sola istanza alla volta.';
    dom.duplicateTakeoverBtn.textContent = 'Usa questa finestra';
  }

  if (dom.duplicateNote) {
    dom.duplicateNote.hidden = true;
    dom.duplicateNote.textContent = '';
  }

  dom.duplicateOverlay.hidden = false;
  document.body.classList.add('is-instance-blocked');
  if (dom.appShell) {
    dom.appShell.setAttribute('aria-hidden', 'true');
    if ('inert' in dom.appShell) {
      dom.appShell.inert = true;
    }
  }
}

function hideDuplicateInstanceOverlay() {
  if (!dom.duplicateOverlay) return;
  dom.duplicateOverlay.hidden = true;
  document.body.classList.remove('is-instance-blocked');
  if (dom.appShell) {
    dom.appShell.removeAttribute('aria-hidden');
    if ('inert' in dom.appShell) {
      dom.appShell.inert = false;
    }
  }
}

function bindEvents() {
  dom.themeToggleBtn.addEventListener('click', toggleTheme);

  dom.refreshBtn.addEventListener('click', () => {
    loadScheduleData({ forceRefresh: true });
  });

  dom.installBtn.addEventListener('click', handleInstallClick);

  dom.iosBannerClose.addEventListener('click', () => {
    dom.iosBanner.hidden = true;
    try {
      localStorage.setItem(CONFIG.STORAGE_KEYS.IOS_BANNER_DISMISSED, '1');
    } catch {
      // Ignora errori localStorage
    }
  });

  dom.pushToggleBtn.addEventListener('click', handlePushToggle);

  if (dom.geoToggleBtn) {
    dom.geoToggleBtn.addEventListener('click', handleGeoToggle);
  }

  if (dom.geoDetectBtn) {
    dom.geoDetectBtn.addEventListener('click', runGeolocationDetection);
  }

  dom.searchInput.addEventListener('input', (event) => {
    appState.searchQuery = event.target.value;
    appState.hideSuggestionsForQuery = '';
    dom.searchClearBtn.hidden = appState.searchQuery.trim().length === 0;
    renderAllZones();
  });

  dom.searchClearBtn.addEventListener('click', () => {
    appState.searchQuery = '';
    appState.hideSuggestionsForQuery = '';
    dom.searchInput.value = '';
    dom.searchClearBtn.hidden = true;
    dom.searchInput.focus();
    renderAllZones();
  });

  // Delega eventi per pulsanti preferiti, suggerimenti e azioni onboarding
  document.addEventListener('click', (event) => {
    const suggestionBtn = event.target.closest('[data-action="select-suggestion"]');
    if (suggestionBtn) {
      const label = suggestionBtn.dataset.suggestionLabel || '';
      const zoneId = suggestionBtn.dataset.zoneId || '';
      if (label) {
        appState.searchQuery = label;
        appState.hideSuggestionsForQuery = label;
        dom.searchInput.value = label;
        dom.searchClearBtn.hidden = false;
        renderAllZones();

        if (zoneId) {
          const card = dom.zonesContainer.querySelector(
            `.zone-card[data-zone-id="${CSS.escape(zoneId)}"]`
          );
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.classList.remove('is-spotlight');
            void card.offsetWidth;
            card.classList.add('is-spotlight');
          }
        }
      }
      return;
    }

    const geoApplyBtn = event.target.closest('[data-action="geo-apply-search"]');
    if (geoApplyBtn) {
      const queryText = geoApplyBtn.dataset.geoQuery || '';
      const zoneId = geoApplyBtn.dataset.zoneId || '';
      if (queryText) {
        appState.searchQuery = queryText;
        appState.hideSuggestionsForQuery = zoneId ? queryText : '';
        dom.searchInput.value = queryText;
        dom.searchClearBtn.hidden = false;
        renderAllZones();

        if (zoneId) {
          const card = dom.zonesContainer.querySelector(
            `.zone-card[data-zone-id="${CSS.escape(zoneId)}"]`
          );
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.classList.remove('is-spotlight');
            void card.offsetWidth;
            card.classList.add('is-spotlight');
          }
        } else {
          dom.searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      return;
    }

    const favBtn = event.target.closest('[data-action="toggle-favorite"]');
    if (favBtn) {
      const zoneId = favBtn.dataset.zoneId;
      if (zoneId) {
        toggleFavoriteZone(zoneId);
      }
      return;
    }

    const focusSearchBtn = event.target.closest('[data-action="focus-search"]');
    if (focusSearchBtn) {
      dom.searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => dom.searchInput.focus(), 250);
      return;
    }

    const triggerPushBtn = event.target.closest('[data-action="trigger-push"]');
    if (triggerPushBtn) {
      handlePushToggle();
      return;
    }

    const retryBtn = event.target.closest('[data-action="retry-load"]');
    if (retryBtn) {
      loadScheduleData({ forceRefresh: true });
    }
  });

  window.addEventListener('online', () => {
    showToast('Connessione ripristinata. Aggiornamento turni…');
    loadScheduleData({ forceRefresh: true });
  });

  window.addEventListener('offline', () => {
    if (appState.schedule) {
      renderStatusBanner('offline', appState.cachedAt || appState.schedule.updatedAt);
    }
  });
}

/* ============================================================================
 * TEMA SCURO / CHIARO
 * ========================================================================== */

function initTheme() {
  let savedTheme = 'dark';
  try {
    const stored = localStorage.getItem(CONFIG.STORAGE_KEYS.THEME);
    if (stored === 'light' || stored === 'dark') {
      savedTheme = stored;
    }
  } catch {
    // Default dark
  }
  applyTheme(savedTheme);
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.THEME, next);
  } catch {
    // Ignora
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'light' ? '#f4f7fa' : '#0b1117');
  }
  if (dom.themeToggleBtn) {
    const isLight = theme === 'light';
    dom.themeToggleBtn.setAttribute(
      'aria-label',
      isLight ? 'Attiva tema scuro' : 'Attiva tema chiaro'
    );
    dom.themeToggleBtn.setAttribute(
      'title',
      isLight ? 'Passa al tema scuro' : 'Passa al tema chiaro'
    );
  }
}

/* ============================================================================
 * INSTALLAZIONE PWA (ANDROID & IOS)
 * ========================================================================== */

function setupInstallGuidance() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    appState.deferredInstallPrompt = event;
    dom.installBtn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    appState.deferredInstallPrompt = null;
    dom.installBtn.hidden = true;
    showToast('App installata correttamente sullo smartphone!');
  });

  if (isIOSNonStandalone()) {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(CONFIG.STORAGE_KEYS.IOS_BANNER_DISMISSED) === '1';
    } catch {
      dismissed = false;
    }

    if (!dismissed) {
      dom.iosBanner.hidden = false;
    }
  }

  if (isStandaloneMode()) {
    dom.installBtn.hidden = true;
    dom.iosBanner.hidden = true;
  }
}

async function handleInstallClick() {
  if (!appState.deferredInstallPrompt) {
    return;
  }

  try {
    appState.deferredInstallPrompt.prompt();
    const choice = await appState.deferredInstallPrompt.userChoice;
    if (choice && choice.outcome === 'accepted') {
      dom.installBtn.hidden = true;
    }
  } catch (err) {
    console.warn('[PWA] Prompt di installazione interrotto:', err);
  } finally {
    appState.deferredInstallPrompt = null;
  }
}

function setupOfficialSheetLink() {
  if (isOfficialSheetConfigured()) {
    dom.officialSheetLink.href = CONFIG.OFFICIAL_SHEET_URL;
    dom.officialSheetLink.hidden = false;
  } else {
    dom.officialSheetLink.hidden = true;
  }
}

/* ============================================================================
 * CARICAMENTO DATI, CACHE LOCALE E MODALITÀ DEMO
 * ========================================================================== */

async function loadScheduleData({ forceRefresh = false } = {}) {
  if (appState.isRefreshing) {
    return;
  }

  appState.isRefreshing = true;
  dom.refreshBtn.classList.add('is-spinning');
  dom.refreshBtn.disabled = true;

  if (!appState.schedule) {
    renderLoadingSkeleton();
  }

  try {
    // Modalità Demo automatica se APPS_SCRIPT_URL non è ancora configurato
    if (!isAppsScriptConfigured()) {
      if (CONFIG.DEMO_MODE_IF_UNCONFIGURED) {
        const mockData = getMockScheduleData();
        appState.schedule = mockData;
        appState.sourceMode = 'demo';
        appState.cachedAt = mockData.updatedAt;
        saveCachedSchedule(mockData);
        renderAll();
        renderStatusBanner('demo');
        if (forceRefresh) {
          showToast('Dati dimostrativi aggiornati.');
        }
        return;
      }

      throw new Error('URL Google Apps Script non configurato in js/config.js.');
    }

    // Fetch live dall'endpoint Apps Script con timeout di sicurezza
    const data = await fetchWithTimeout(CONFIG.APPS_SCRIPT_URL, CONFIG.FETCH_TIMEOUT_MS);
    if (!data || data.error || !Array.isArray(data.zones)) {
      throw new Error(data?.message || 'Formato JSON non valido ricevuto dal server.');
    }

    appState.schedule = data;
    appState.sourceMode = 'live';
    appState.cachedAt = new Date().toISOString();
    saveCachedSchedule(data);

    renderAll();
    renderStatusBanner(navigator.onLine ? 'none' : 'offline', appState.cachedAt);

    if (forceRefresh) {
      showToast('Turni aggiornati dal foglio ufficiale.');
    }
  } catch (err) {
    console.warn('[Dati] Impossibile caricare dati live:', err);

    const cached = loadCachedSchedule();
    if (cached && cached.data && Array.isArray(cached.data.zones)) {
      appState.schedule = cached.data;
      appState.sourceMode = 'offline-cache';
      appState.cachedAt = cached.savedAt || cached.data.updatedAt;
      renderAll();
      renderStatusBanner('offline', appState.cachedAt);
      if (forceRefresh) {
        showToast('Rete non disponibile: mostrati gli ultimi turni salvati.');
      }
    } else {
      appState.sourceMode = 'error';
      renderErrorState(err.message);
      renderStatusBanner('error');
    }
  } finally {
    appState.isRefreshing = false;
    dom.refreshBtn.classList.remove('is-spinning');
    dom.refreshBtn.disabled = false;
  }
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Errore HTTP ${response.status} dal backend.`);
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function saveCachedSchedule(data) {
  try {
    const entry = {
      savedAt: new Date().toISOString(),
      data
    };
    localStorage.setItem(CONFIG.STORAGE_KEYS.CACHE, JSON.stringify(entry));
  } catch {
    // Ignora errori quota
  }
}

function loadCachedSchedule() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.CACHE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ============================================================================
 * GESTIONE PREFERITI E SINCRONIZZAZIONE TAG ONESIGNAL
 * ========================================================================== */

function loadFavorites() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.FAVORITES);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavorites(ids) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.FAVORITES, JSON.stringify(ids));
  } catch {
    // Ignora errori quota
  }
}

function getFavoriteTagKeys() {
  return appState.favorites.map((id) => (id.startsWith('zone_') ? id : `zone_${id}`));
}

async function toggleFavoriteZone(zoneId) {
  const index = appState.favorites.indexOf(zoneId);
  const zoneObj = appState.schedule?.zones?.find((z) => z.id === zoneId);
  const label = zoneObj ? zoneObj.name : zoneId.replace(/_/g, ' ');

  if (index === -1) {
    appState.favorites.push(zoneId);
    showToast(`${label} aggiunta alle tue zone.`);
  } else {
    appState.favorites.splice(index, 1);
    showToast(`${label} rimossa dalle tue zone.`);
  }

  saveFavorites(appState.favorites);
  renderFavorites();
  renderAllZones();
  renderGeolocationUI();

  await syncZoneTags(getFavoriteTagKeys());
}

/* ============================================================================
 * CONTROLLI NOTIFICHE PUSH
 * ========================================================================== */

async function handlePushToggle() {
  dom.pushToggleBtn.disabled = true;
  const result = await togglePushNotifications(getFavoriteTagKeys());
  dom.pushToggleBtn.disabled = false;

  renderPushControls(getPushState());
  if (result && result.message) {
    showToast(result.message);
  }
}

function renderPushControls(state) {
  if (!state) {
    return;
  }

  dom.pushCard.dataset.status = state.status;
  dom.pushDeniedGuide.hidden = state.status !== 'denied';

  switch (state.status) {
    case 'active':
      dom.pushStatusBadge.textContent = 'Attive';
      dom.pushStatusBadge.className = 'status-pill status-pill--active';
      dom.pushDescription.textContent =
        appState.favorites.length > 0
          ? `Riceverai un avviso automatico per le ${appState.favorites.length} ${appState.favorites.length === 1 ? 'zona selezionata' : 'zone selezionate'}.`
          : 'Notifiche attive: seleziona almeno una zona preferita per ricevere gli avvisi mirati.';
      dom.pushToggleBtn.textContent = 'Disattiva';
      dom.pushToggleBtn.className = 'btn btn--ghost';
      dom.pushToggleBtn.disabled = false;
      break;

    case 'inactive':
      dom.pushStatusBadge.textContent = 'Disattivate';
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent =
        'Attiva le notifiche per ricevere un avviso appena viene pubblicato o modificato un turno.';
      dom.pushToggleBtn.textContent = 'Attiva notifiche';
      dom.pushToggleBtn.className = 'btn btn--primary';
      dom.pushToggleBtn.disabled = false;
      break;

    case 'denied':
      dom.pushStatusBadge.textContent = 'Permesso negato';
      dom.pushStatusBadge.className = 'status-pill status-pill--warn';
      dom.pushDescription.textContent =
        'Il browser ha bloccato le notifiche per questo sito.';
      dom.pushToggleBtn.textContent = 'Come riattivare';
      dom.pushToggleBtn.className = 'btn btn--ghost';
      dom.pushToggleBtn.disabled = false;
      break;

    case 'ios_install_required':
      dom.pushStatusBadge.textContent = 'Installa su Home';
      dom.pushStatusBadge.className = 'status-pill status-pill--info';
      dom.pushDescription.textContent =
        'Su iOS 16.4+ le notifiche push si attivano aprendo l’app dalla schermata Home.';
      dom.pushToggleBtn.textContent = 'Vedi istruzioni';
      dom.pushToggleBtn.className = 'btn btn--ghost';
      dom.pushToggleBtn.disabled = false;
      dom.iosBanner.hidden = false;
      break;

    case 'unconfigured':
      dom.pushStatusBadge.textContent = 'Non configurate';
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent =
        'Inserisci ONESIGNAL_APP_ID in js/config.js per abilitare le notifiche push automatiche.';
      dom.pushToggleBtn.textContent = 'Non configurate';
      dom.pushToggleBtn.className = 'btn btn--ghost';
      dom.pushToggleBtn.disabled = true;
      break;

    case 'unsupported':
      dom.pushStatusBadge.textContent = 'Non supportate';
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent =
        'Questo browser non supporta le notifiche Web Push. Puoi comunque consultare i turni offline.';
      dom.pushToggleBtn.textContent = 'Non disponibili';
      dom.pushToggleBtn.className = 'btn btn--ghost';
      dom.pushToggleBtn.disabled = true;
      break;

    default:
      dom.pushStatusBadge.textContent = 'Verifica…';
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent = 'Inizializzazione del servizio notifiche…';
      dom.pushToggleBtn.textContent = 'Attendi…';
      dom.pushToggleBtn.className = 'btn btn--ghost';
      dom.pushToggleBtn.disabled = true;
      break;
  }
}

/* ============================================================================
 * RENDERING SEZIONI PRINCIPALI
 * ========================================================================== */

function renderAll() {
  appState.searchIndex = buildSearchIndex(appState.schedule?.zones || []);
  renderLastUpdate();
  renderFavorites();
  renderAllZones();
  renderGeolocationUI();
  renderPushControls(getPushState());
}

/* ============================================================================
 * GEOLOCALIZZAZIONE OPZIONALE (DISATTIVATA DI DEFAULT)
 * ========================================================================== */

function initGeolocationUI() {
  appState.geo.supported = isGeolocationSupported();
  // Disattivata di default: anche se l'utente l'ha abilitata in precedenza,
  // non rileva automaticamente all'avvio per evitare posizionamenti fuori area.
  appState.geo.enabled = appState.geo.supported && loadGeolocationEnabled();
  appState.geo.isLocating = false;
  appState.geo.lastResult = null;
  renderGeolocationUI();
}

async function handleGeoToggle() {
  if (!appState.geo.supported) {
    showToast('Geolocalizzazione non supportata su questo browser.');
    return;
  }

  if (appState.geo.enabled) {
    appState.geo.enabled = false;
    appState.geo.isLocating = false;
    appState.geo.lastResult = null;
    saveGeolocationEnabled(false);
    renderGeolocationUI();
    showToast('Geolocalizzazione disattivata.');
    return;
  }

  appState.geo.enabled = true;
  saveGeolocationEnabled(true);
  renderGeolocationUI();
  await runGeolocationDetection();
}

async function runGeolocationDetection() {
  if (!appState.geo.supported || !appState.geo.enabled || appState.geo.isLocating) {
    return;
  }

  appState.geo.isLocating = true;
  renderGeolocationUI();

  const result = await detectCurrentLocation();

  // Se l'utente ha disattivato il GPS mentre il rilevamento era in corso, ignora il risultato
  if (!appState.geo.enabled) {
    appState.geo.isLocating = false;
    renderGeolocationUI();
    return;
  }

  appState.geo.isLocating = false;

  if (!result.ok && result.errorCode === 'denied') {
    appState.geo.enabled = false;
    saveGeolocationEnabled(false);
  }

  appState.geo.lastResult = result;
  renderGeolocationUI();
}

function renderGeolocationUI() {
  if (!dom.geoCard) {
    return;
  }

  const { supported, enabled, isLocating, lastResult } = appState.geo;

  if (!supported) {
    dom.geoStatusBadge.textContent = 'Non supportata';
    dom.geoStatusBadge.className = 'status-pill status-pill--neutral';
    dom.geoDescription.textContent =
      'Questo browser o dispositivo non supporta la geolocalizzazione. Usa la barra di ricerca per trovare la tua via.';
    dom.geoToggleBtn.textContent = 'Non disponibile';
    dom.geoToggleBtn.disabled = true;
    dom.geoToggleBtn.setAttribute('aria-pressed', 'false');
    dom.geoDetectBtn.hidden = true;
    dom.geoResult.hidden = true;
    return;
  }

  dom.geoToggleBtn.disabled = isLocating;
  dom.geoToggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');

  if (isLocating) {
    dom.geoStatusBadge.textContent = 'Rilevamento…';
    dom.geoStatusBadge.className = 'status-pill status-pill--info';
    dom.geoToggleBtn.textContent = 'Disattiva';
    dom.geoDetectBtn.hidden = false;
    dom.geoDetectBtn.disabled = true;
    dom.geoDetectBtn.textContent = 'Attendi…';
    dom.geoResult.className = 'geo-result geo-result--info';
    dom.geoResult.innerHTML =
      '<p class="geo-result__text">Rilevamento posizione GPS in corso (solo su tua richiesta)…</p>';
    dom.geoResult.hidden = false;
    return;
  }

  if (!enabled) {
    const wasDenied = lastResult && !lastResult.ok && lastResult.errorCode === 'denied';
    dom.geoStatusBadge.textContent = wasDenied ? 'Permesso negato' : 'Disattivata';
    dom.geoStatusBadge.className = wasDenied
      ? 'status-pill status-pill--warn'
      : 'status-pill status-pill--neutral';
    dom.geoDescription.textContent =
      'Disattivata di default: attivala solo quando ti trovi a Raffadali nella via della fornitura idrica, per evitare posizionamenti fuori area.';
    dom.geoToggleBtn.textContent = 'Attiva GPS';
    dom.geoToggleBtn.className = 'btn btn--ghost btn--sm';
    dom.geoDetectBtn.hidden = true;

    if (wasDenied) {
      dom.geoResult.className = 'geo-result geo-result--warn';
      dom.geoResult.innerHTML = `<p class="geo-result__text">${escapeHtml(lastResult.message)}</p>`;
      dom.geoResult.hidden = false;
    } else {
      dom.geoResult.hidden = true;
      dom.geoResult.innerHTML = '';
    }
    return;
  }

  // Geolocalizzazione attivata dall'utente
  dom.geoToggleBtn.textContent = 'Disattiva';
  dom.geoToggleBtn.className = 'btn btn--ghost btn--sm';
  dom.geoDetectBtn.hidden = false;
  dom.geoDetectBtn.disabled = false;
  dom.geoDetectBtn.textContent = lastResult ? 'Aggiorna posizione' : 'Rileva posizione';
  dom.geoDescription.textContent =
    'Attiva su richiesta: tocca «Rileva posizione» solo quando sei nella via della fornitura a Raffadali.';

  if (!lastResult) {
    dom.geoStatusBadge.textContent = 'Attiva (pronta)';
    dom.geoStatusBadge.className = 'status-pill status-pill--active';
    dom.geoResult.hidden = true;
    dom.geoResult.innerHTML = '';
    return;
  }

  if (!lastResult.ok) {
    dom.geoStatusBadge.textContent = 'Errore GPS';
    dom.geoStatusBadge.className = 'status-pill status-pill--warn';
    dom.geoResult.className = 'geo-result geo-result--warn';
    dom.geoResult.innerHTML = `<p class="geo-result__text">${escapeHtml(lastResult.message)}</p>`;
    dom.geoResult.hidden = false;
    return;
  }

  if (lastResult.outOfArea) {
    const distLabel = lastResult.distanceKm.toFixed(1).replace('.', ',');
    const placeDetail = lastResult.municipality
      ? `Comune rilevato: ${lastResult.municipality} (~${distLabel} km da Raffadali)`
      : `Distanza stimata: circa ${distLabel} km dal centro di Raffadali`;

    dom.geoStatusBadge.textContent = 'Fuori area';
    dom.geoStatusBadge.className = 'status-pill status-pill--warn';
    dom.geoResult.className = 'geo-result geo-result--warn';
    dom.geoResult.innerHTML = `
      <p class="geo-result__title">Posizione fuori dal Comune di Raffadali</p>
      <p class="geo-result__text">
        ${escapeHtml(placeDetail)}. La ricerca e le tue zone non sono state modificate: usa la barra di ricerca qui sotto per trovare la via della tua fornitura.
      </p>
    `;
    dom.geoResult.hidden = false;
    return;
  }

  // Dentro Raffadali!
  dom.geoStatusBadge.textContent = 'A Raffadali';
  dom.geoStatusBadge.className = 'status-pill status-pill--active';

  const accuracyLabel = lastResult.coords?.accuracy ? ` (±${lastResult.coords.accuracy} m)` : '';

  if (lastResult.street && appState.searchIndex.length > 0) {
    const searchOutcome = searchZones(appState.searchIndex, lastResult.street);
    const bestMatch = searchOutcome.results[0] || null;

    if (bestMatch) {
      const zone = bestMatch.zone;
      const isFav = appState.favorites.includes(zone.id);
      const matchedStreetLabel = bestMatch.matchedStreets[0]?.label || lastResult.street;

      dom.geoResult.className = 'geo-result geo-result--match';
      dom.geoResult.innerHTML = `
        <p class="geo-result__title">Posizione rilevata: ${escapeHtml(lastResult.street)}${escapeHtml(accuracyLabel)}</p>
        <p class="geo-result__text">
          Corrispondenza trovata: <strong>${escapeHtml(zone.name)}</strong> (${escapeHtml(matchedStreetLabel)}).
        </p>
        <div class="geo-result__actions">
          <button
            type="button"
            class="btn btn--secondary btn--sm"
            data-action="geo-apply-search"
            data-geo-query="${escapeHtml(matchedStreetLabel)}"
            data-zone-id="${escapeHtml(zone.id)}"
          >
            Mostra ${escapeHtml(zone.name)}
          </button>
          <button
            type="button"
            class="fav-btn${isFav ? ' is-active' : ''}"
            data-action="toggle-favorite"
            data-zone-id="${escapeHtml(zone.id)}"
            aria-pressed="${isFav ? 'true' : 'false'}"
          >
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
            <span>${isFav ? 'Seguita' : `Segui ${escapeHtml(zone.name)}`}</span>
          </button>
        </div>
      `;
      dom.geoResult.hidden = false;
      return;
    }

    // Via rilevata a Raffadali, ma nessuna corrispondenza diretta in tabella
    dom.geoResult.className = 'geo-result geo-result--info';
    dom.geoResult.innerHTML = `
      <p class="geo-result__title">Posizione rilevata: ${escapeHtml(lastResult.street)}${escapeHtml(accuracyLabel)}</p>
      <p class="geo-result__text">
        Nessuna corrispondenza automatica diretta per questa via: prova a cercarla manualmente per vedere le vie vicine.
      </p>
      <div class="geo-result__actions">
        <button
          type="button"
          class="btn btn--secondary btn--sm"
          data-action="geo-apply-search"
          data-geo-query="${escapeHtml(lastResult.street)}"
        >
          Cerca «${escapeHtml(lastResult.street)}»
        </button>
      </div>
    `;
    dom.geoResult.hidden = false;
    return;
  }

  // Dentro Raffadali ma senza nome via (es. offline o mappa senza toponimo)
  dom.geoResult.className = 'geo-result geo-result--info';
  dom.geoResult.innerHTML = `
    <p class="geo-result__title">Ti trovi nell’area di Raffadali${escapeHtml(accuracyLabel)}</p>
    <p class="geo-result__text">
      Non è stato possibile ricavare automaticamente il nome della via (connessione assente o via non mappata). Usa la barra di ricerca qui sotto.
    </p>
  `;
  dom.geoResult.hidden = false;
}

function renderStatusBanner(mode, timestamp) {
  if (mode === 'none') {
    dom.statusBanner.hidden = true;
    return;
  }

  dom.statusBanner.hidden = false;
  dom.statusBanner.className = `status-banner status-banner--${mode}`;

  if (mode === 'demo') {
    dom.statusBannerText.textContent =
      'Modalità Demo attiva — dati di esempio realistici. Configura APPS_SCRIPT_URL in js/config.js per collegare il foglio ufficiale.';
  } else if (mode === 'offline') {
    const formatted = formatTimestamp(timestamp);
    dom.statusBannerText.textContent = formatted
      ? `Modalità offline — ultimo aggiornamento ${formatted}`
      : 'Modalità offline — visualizzazione degli ultimi dati salvati sul dispositivo.';
  } else if (mode === 'error') {
    dom.statusBannerText.textContent =
      'Connessione non riuscita e nessun dato salvato in locale.';
  }
}

function renderLastUpdate() {
  if (!appState.schedule) {
    dom.lastUpdateLabel.textContent = 'In attesa di aggiornamento…';
    return;
  }

  const label = formatTimestamp(appState.schedule.updatedAt);
  if (appState.sourceMode === 'demo') {
    dom.lastUpdateLabel.textContent = `Modalità Demo • Settimana simulata (${appState.schedule.zones.length} zone)`;
  } else {
    dom.lastUpdateLabel.textContent = `Aggiornato: ${label} • Scheda ${appState.schedule.sheetName || 'SETTIMANALE'}`;
  }
}

function renderFavorites() {
  if (!appState.schedule) {
    return;
  }

  const zoneMap = new Map(appState.schedule.zones.map((z) => [z.id, z]));
  const favoriteZones = appState.favorites
    .map((id) => zoneMap.get(id))
    .filter(Boolean);

  dom.favoritesCount.textContent =
    favoriteZones.length > 0 ? `${favoriteZones.length}` : '0';

  if (favoriteZones.length === 0) {
    dom.favoritesContainer.innerHTML = `
      <div class="onboarding-card">
        <div class="onboarding-card__header">
          <h3 class="onboarding-card__title">Configura le tue zone in 2 passi</h3>
          <p class="onboarding-card__subtitle">
            Nessun account richiesto: le scelte restano salvate sul tuo telefono.
          </p>
        </div>
        <ol class="onboarding-steps">
          <li class="onboarding-step">
            <span class="onboarding-step__num" aria-hidden="true">1</span>
            <div class="onboarding-step__body">
              <strong>Cerca la tua via e seleziona la zona</strong>
              <span>Tocca «Segui» sulla zona che ti interessa per fissarla qui in alto.</span>
            </div>
            <button type="button" class="btn btn--secondary btn--sm" data-action="focus-search">
              Cerca via
            </button>
          </li>
          <li class="onboarding-step">
            <span class="onboarding-step__num" aria-hidden="true">2</span>
            <div class="onboarding-step__body">
              <strong>Attiva le notifiche</strong>
              <span>Ti avvisiamo appena cambia o viene inserito un nuovo orario sul foglio.</span>
            </div>
            <button type="button" class="btn btn--primary btn--sm" data-action="trigger-push">
              Notifiche
            </button>
          </li>
        </ol>
      </div>
    `;
    return;
  }

  const dates = appState.schedule.dates || [];
  dom.favoritesContainer.innerHTML = favoriteZones
    .map((zone) => renderFavoriteZoneCard(zone, dates))
    .join('');
}

function renderFavoriteZoneCard(zone, dates) {
  const nextShiftInfo = resolveNextShift(zone.shifts, dates);
  let highlightHtml = '';

  if (nextShiftInfo.kind === 'time') {
    const dayTag = nextShiftInfo.relativeTag
      ? `<span class="day-chip day-chip--accent">${escapeHtml(nextShiftInfo.relativeTag)}</span>`
      : '';
    highlightHtml = `
      <div class="next-shift next-shift--time">
        <div class="next-shift__meta">
          <span class="next-shift__eyebrow">Prossimo turno</span>
          ${dayTag}
        </div>
        <div class="next-shift__main">
          <span class="next-shift__date">${escapeHtml(capitalizeFirst(nextShiftInfo.shift.date))}</span>
          <span class="next-shift__time">${escapeHtml(nextShiftInfo.shift.timeFormatted)}</span>
        </div>
      </div>
    `;
  } else if (nextShiftInfo.kind === 'notice') {
    highlightHtml = `
      <div class="next-shift next-shift--notice">
        <div class="next-shift__meta">
          <span class="next-shift__eyebrow">Avviso servizio</span>
          <span class="day-chip day-chip--warn">${escapeHtml(capitalizeFirst(nextShiftInfo.shift.date))}</span>
        </div>
        <div class="next-shift__notice-text">
          ${escapeHtml(nextShiftInfo.shift.rawValue)}
        </div>
      </div>
    `;
  } else {
    highlightHtml = `
      <div class="next-shift next-shift--empty">
        <span class="next-shift__eyebrow">Stato settimana</span>
        <p class="next-shift__empty-text">Nessun turno previsto questa settimana</p>
      </div>
    `;
  }

  return `
    <article class="zone-card zone-card--favorite" data-zone-id="${escapeHtml(zone.id)}">
      <div class="zone-card__top">
        <div class="zone-card__title-group">
          <span class="zone-badge zone-badge--favorite">${escapeHtml(zone.name)}</span>
          <span class="zone-tag-meta">${zone.shifts.length} ${zone.shifts.length === 1 ? 'turno' : 'turni'} in tabella</span>
        </div>
        <button
          type="button"
          class="fav-btn is-active"
          data-action="toggle-favorite"
          data-zone-id="${escapeHtml(zone.id)}"
          aria-pressed="true"
          aria-label="Rimuovi ${escapeHtml(zone.name)} dalle tue zone"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
          <span>Seguita</span>
        </button>
      </div>

      ${highlightHtml}

      ${renderWeekPills(zone, dates)}

      <details class="streets-details">
        <summary class="streets-details__summary">
          <span>Vie incluse nella zona</span>
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </summary>
        <p class="streets-details__text">${escapeHtml(zone.streets || 'Elenco vie non disponibile.')}</p>
      </details>
    </article>
  `;
}

function renderSearchSuggestions(searchOutcome, dates) {
  if (!dom.searchSuggestions) {
    return;
  }

  const query = appState.searchQuery.trim();
  const shouldHide =
    query.length === 0 ||
    appState.hideSuggestionsForQuery === query ||
    searchOutcome.suggestions.length === 0;

  if (dom.searchHint) {
    dom.searchHint.hidden = query.length > 0;
  }

  if (shouldHide) {
    dom.searchSuggestions.hidden = true;
    dom.searchSuggestions.innerHTML = '';
    return;
  }

  const zoneById = new Map((appState.schedule?.zones || []).map((z) => [z.id, z]));
  const headingText = searchOutcome.hasOnlyFuzzy
    ? 'Forse cercavi una di queste vie?'
    : 'Corrispondenze trovate negli elenchi';

  const itemsHtml = searchOutcome.suggestions
    .map((item) => {
      const zoneObj = zoneById.get(item.zoneId);
      const nextInfo = zoneObj ? resolveNextShift(zoneObj.shifts, dates) : { kind: 'empty' };

      let nextLabel = '';
      if (nextInfo.kind === 'time') {
        nextLabel = `${formatShortDate(nextInfo.shift.date)} • ${nextInfo.shift.timeFormatted}`;
      } else if (nextInfo.kind === 'notice') {
        nextLabel = 'Avviso';
      }

      let noteChip = '';
      if (item.note) {
        noteChip = `<span class="suggestion-item__note">${escapeHtml(item.note)}</span>`;
      } else if (item.kind === 'fuzzy') {
        noteChip = '<span class="suggestion-item__note">simile</span>';
      }

      const displayLabel = highlightText(item.label, query);

      return `
        <button
          type="button"
          class="suggestion-item"
          data-action="select-suggestion"
          data-zone-id="${escapeHtml(item.zoneId)}"
          data-suggestion-label="${escapeHtml(item.label)}"
        >
          <span class="suggestion-item__main">
            <span class="suggestion-item__label">${displayLabel}</span>
            ${noteChip}
          </span>
          <span class="suggestion-item__meta">
            <span class="suggestion-item__zone">${escapeHtml(item.zoneName)}</span>
            ${nextLabel ? `<span class="suggestion-item__shift">${escapeHtml(nextLabel)}</span>` : ''}
          </span>
        </button>
      `;
    })
    .join('');

  dom.searchSuggestions.innerHTML = `
    <div class="search-suggestions__header">
      <span>${escapeHtml(headingText)}</span>
      <span class="search-suggestions__tip">Tocca per selezionare</span>
    </div>
    <div class="search-suggestions__list">${itemsHtml}</div>
  `;
  dom.searchSuggestions.hidden = false;
}

function renderAllZones() {
  if (!appState.schedule) {
    return;
  }

  const allZones = appState.schedule.zones || [];
  const dates = appState.schedule.dates || [];
  const query = appState.searchQuery.trim();
  const searchOutcome = searchZones(appState.searchIndex, query);
  const filtered = searchOutcome.results;

  renderSearchSuggestions(searchOutcome, dates);

  if (query) {
    dom.zonesCount.textContent = searchOutcome.hasOnlyFuzzy
      ? `${filtered.length} ${filtered.length === 1 ? 'proposta simile' : 'proposte simili'}`
      : `${filtered.length} di ${allZones.length} zone`;
  } else {
    dom.zonesCount.textContent = `${allZones.length} zone`;
  }

  if (filtered.length === 0) {
    dom.zonesContainer.innerHTML = `
      <div class="empty-state">
        <p class="empty-state__title">Nessuna zona trovata per «${escapeHtml(query)}»</p>
        <p class="empty-state__hint">Prova con il solo nome della via (es. «Lenin», «Curiel», «Umberto», «Buagimi»), un codice («F16», «B 12») o la zona («8», «11A»).</p>
      </div>
    `;
    return;
  }

  const favSet = new Set(appState.favorites);

  dom.zonesContainer.innerHTML = filtered
    .map((entry) => {
      const zone = entry.zone;
      const isFav = favSet.has(zone.id);
      const nextInfo = resolveNextShift(zone.shifts, dates);
      const matchedStreets = entry.matchedStreets || [];
      const streetsMatch = query.length > 0 && matchedStreets.length > 0;

      let summaryBadgeHtml = '<span class="mini-status mini-status--empty">Nessun turno</span>';
      if (nextInfo.kind === 'time') {
        const shortDay = formatShortDate(nextInfo.shift.date);
        summaryBadgeHtml = `<span class="mini-status mini-status--time">${escapeHtml(shortDay)} • ${escapeHtml(nextInfo.shift.timeFormatted)}</span>`;
      } else if (nextInfo.kind === 'notice') {
        summaryBadgeHtml = `<span class="mini-status mini-status--warn">Avviso: ${escapeHtml(truncateText(nextInfo.shift.rawValue, 32))}</span>`;
      }

      const highlightedName = highlightText(zone.name, query);
      const highlightedStreets = streetsMatch
        ? highlightMatchedStreets(zone.streets || 'Elenco vie non disponibile.', matchedStreets, query)
        : highlightText(zone.streets || 'Elenco vie non disponibile.', query);

      let matchBannerHtml = '';
      if (streetsMatch) {
        const primary = matchedStreets[0];
        const extraCount = matchedStreets.length - 1;
        const prefixText =
          primary.kind === 'fuzzy'
            ? 'Corrispondenza simile'
            : primary.kind === 'range'
              ? 'Via nel tratto'
              : 'Via trovata';
        const noteText = primary.note ? ` (${primary.note})` : '';
        const extraText = extraCount > 0 ? ` +${extraCount}` : '';
        matchBannerHtml = `
          <div class="match-banner${primary.kind === 'fuzzy' ? ' match-banner--fuzzy' : ''}">
            <span class="match-banner__eyebrow">${escapeHtml(prefixText)}:</span>
            <strong class="match-banner__street">${escapeHtml(primary.label)}${escapeHtml(noteText)}${escapeHtml(extraText)}</strong>
          </div>
        `;
      }

      return `
        <article class="zone-card${isFav ? ' is-followed' : ''}" data-zone-id="${escapeHtml(zone.id)}">
          <div class="zone-card__top">
            <div class="zone-card__title-group">
              <span class="zone-badge">${highlightedName}</span>
              ${summaryBadgeHtml}
            </div>
            <button
              type="button"
              class="fav-btn${isFav ? ' is-active' : ''}"
              data-action="toggle-favorite"
              data-zone-id="${escapeHtml(zone.id)}"
              aria-pressed="${isFav ? 'true' : 'false'}"
              aria-label="${isFav ? 'Rimuovi' : 'Aggiungi'} ${escapeHtml(zone.name)} ${isFav ? 'dalle' : 'alle'} tue zone"
            >
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
              <span>${isFav ? 'Seguita' : 'Segui'}</span>
            </button>
          </div>

          ${matchBannerHtml}

          ${renderWeekPills(zone, dates)}

          <details class="streets-details"${streetsMatch ? ' open' : ''}>
            <summary class="streets-details__summary">
              <span>Vie della zona</span>
              <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </summary>
            <p class="streets-details__text">${highlightedStreets}</p>
          </details>
        </article>
      `;
    })
    .join('');
}

function renderWeekPills(zone, dates) {
  if (!dates || dates.length === 0) {
    return '';
  }

  const shiftByDate = new Map(zone.shifts.map((s) => [s.date, s]));
  const todayStart = getTodayStart();

  const pillsHtml = dates
    .map((dateLabel) => {
      const shift = shiftByDate.get(dateLabel);
      const parsedDate = parseItalianDateLabel(dateLabel);
      const isToday = parsedDate ? parsedDate.getTime() === todayStart.getTime() : false;
      const isPast = parsedDate ? parsedDate.getTime() < todayStart.getTime() : false;

      const { weekdayShort, dayNum } = splitShortDateParts(dateLabel);

      let stateClass = 'week-pill--empty';
      let valueHtml = '<span class="week-pill__value">—</span>';
      let titleAttr = `${dateLabel}: nessun turno`;

      if (shift && shift.type === 'time') {
        stateClass = 'week-pill--time';
        valueHtml = `<span class="week-pill__value">${escapeHtml(shift.timeFormatted)}</span>`;
        titleAttr = `${dateLabel}: erogazione ore ${shift.timeFormatted}`;
      } else if (shift && shift.type === 'notice') {
        stateClass = 'week-pill--notice';
        valueHtml = '<span class="week-pill__value">Avviso</span>';
        titleAttr = `${dateLabel}: ${shift.rawValue}`;
      }

      const classes = [
        'week-pill',
        stateClass,
        isToday ? 'is-today' : '',
        isPast ? 'is-past' : ''
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <div class="${classes}" title="${escapeHtml(titleAttr)}">
          <span class="week-pill__day">${escapeHtml(weekdayShort)}</span>
          <span class="week-pill__num">${escapeHtml(dayNum)}</span>
          ${valueHtml}
        </div>
      `;
    })
    .join('');

  return `<div class="week-grid" role="list" aria-label="Turni della settimana per ${escapeHtml(zone.name)}">${pillsHtml}</div>`;
}

function renderLoadingSkeleton() {
  const skeleton = `
    <div class="skeleton-card" aria-hidden="true"></div>
    <div class="skeleton-card" aria-hidden="true"></div>
  `;
  dom.favoritesContainer.innerHTML = skeleton;
  dom.zonesContainer.innerHTML = skeleton;
}

function renderErrorState(message) {
  const html = `
    <div class="empty-state empty-state--error">
      <p class="empty-state__title">Impossibile caricare i turni idrici</p>
      <p class="empty-state__hint">${escapeHtml(message || 'Controlla la connessione a Internet e riprova.')}</p>
      <button type="button" class="btn btn--primary btn--sm" data-action="retry-load">Riprova</button>
    </div>
  `;
  dom.favoritesContainer.innerHTML = html;
  dom.zonesContainer.innerHTML = '';
}

/* ============================================================================
 * PARSING DATE ITALIANE & CALCOLO PROSSIMO TURNO
 * ========================================================================== */

function getTodayStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Converte un'etichetta italiana (es. "giovedì 17 dicembre") in un oggetto Date locale.
 * Gestisce correttamente il passaggio d'anno tra dicembre e gennaio.
 */
function parseItalianDateLabel(label) {
  if (!label) {
    return null;
  }

  const normalized = label.toLowerCase().trim();
  const match = normalized.match(/(\d{1,2})\s+([a-zà-ù]+)/i);
  if (!match) {
    return null;
  }

  const day = parseInt(match[1], 10);
  const monthName = match[2];
  const month = ITALIAN_MONTH_MAP[monthName];
  if (month === undefined || Number.isNaN(day)) {
    return null;
  }

  const now = new Date();
  let year = now.getFullYear();

  // Gestione cambio anno (es. a fine dicembre si legge una data di gennaio, o viceversa)
  if (now.getMonth() === 11 && month === 0) {
    year += 1;
  } else if (now.getMonth() === 0 && month === 11) {
    year -= 1;
  }

  return new Date(year, month, day);
}

/**
 * Trova il prossimo turno utile (da oggi in poi) per la zona.
 * Se esistono solo turni con date non parsabili, usa il primo in ordine di tabella.
 */
function resolveNextShift(shifts, dates) {
  if (!shifts || shifts.length === 0) {
    return { kind: 'empty', shift: null, relativeTag: null };
  }

  const todayStart = getTodayStart();
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(todayStart.getDate() + 1);

  const dateOrder = new Map((dates || []).map((d, idx) => [d, idx]));
  const orderedShifts = [...shifts].sort((a, b) => {
    const idxA = dateOrder.has(a.date) ? dateOrder.get(a.date) : 999;
    const idxB = dateOrder.has(b.date) ? dateOrder.get(b.date) : 999;
    return idxA - idxB;
  });

  // Cerca il primo turno da oggi in avanti
  let chosen = null;
  let chosenDate = null;

  for (const shift of orderedShifts) {
    const parsed = parseItalianDateLabel(shift.date);
    if (!parsed || parsed.getTime() >= todayStart.getTime()) {
      chosen = shift;
      chosenDate = parsed;
      break;
    }
  }

  if (!chosen) {
    return { kind: 'empty', shift: null, relativeTag: null };
  }

  let relativeTag = null;
  if (chosenDate) {
    if (chosenDate.getTime() === todayStart.getTime()) {
      relativeTag = 'Oggi';
    } else if (chosenDate.getTime() === tomorrowStart.getTime()) {
      relativeTag = 'Domani';
    }
  }

  return {
    kind: chosen.type === 'notice' ? 'notice' : 'time',
    shift: chosen,
    relativeTag
  };
}

function splitShortDateParts(label) {
  const parts = String(label || '').trim().split(/\s+/);
  const rawDay = (parts[0] || '').toLowerCase();
  const weekdayShort = WEEKDAY_SHORT_MAP[rawDay] || parts[0]?.slice(0, 3) || '—';
  const dayNum = parts[1] || '';
  return { weekdayShort, dayNum };
}

function formatShortDate(label) {
  const { weekdayShort, dayNum } = splitShortDateParts(label);
  return dayNum ? `${weekdayShort} ${dayNum}` : weekdayShort;
}

/* ============================================================================
 * UTILITY TESTUALI E UI
 * ========================================================================== */

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Evidenzia in sicurezza i termini cercati nel testo senza introdurre HTML non sanitizzato.
 */
function highlightText(sourceText, query) {
  const raw = String(sourceText || '');
  const trimmed = String(query || '').trim();
  if (!trimmed) {
    return escapeHtml(raw);
  }

  const terms = Array.from(
    new Set(trimmed.split(/\s+/).filter((t) => t.length >= 2 || /^\d+$/.test(t)))
  );
  if (terms.length === 0) {
    return escapeHtml(raw);
  }

  const pattern = new RegExp(`(${terms.map(escapeRegex).join('|')})`, 'gi');
  const parts = raw.split(pattern);

  return parts
    .map((part, idx) =>
      idx % 2 === 1
        ? `<mark class="search-mark">${escapeHtml(part)}</mark>`
        : escapeHtml(part)
    )
    .join('');
}

/**
 * Evidenzia nell'elenco vie della zona le voci reali trovate dal motore di ricerca
 * (funziona anche con errori di battitura, codici come "f16" -> "Via F/16" o intervalli "b5" -> "Via B/1 a Via B/9").
 */
function highlightMatchedStreets(streetsText, matchedStreets, query) {
  const raw = String(streetsText || '');
  const labels = Array.from(
    new Set((matchedStreets || []).map((s) => s.label).filter(Boolean))
  ).sort((a, b) => b.length - a.length);

  if (labels.length === 0) {
    return highlightText(raw, query);
  }

  const pattern = new RegExp(`(${labels.map(escapeRegex).join('|')})`, 'gi');
  const parts = raw.split(pattern);

  return parts
    .map((part, idx) =>
      idx % 2 === 1
        ? `<mark class="search-mark">${escapeHtml(part)}</mark>`
        : escapeHtml(part)
    )
    .join('');
}

function capitalizeFirst(str) {
  if (!str) {
    return '';
  }
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function truncateText(text, maxLen) {
  const str = String(text || '');
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
}

function formatTimestamp(isoString) {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function showToast(message) {
  if (!dom.toast) {
    return;
  }
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, 3200);
}
