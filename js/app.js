/**
 * Turni Idrici Raffadali — Logica principale PWA (Vanilla ES6+)
 *
 * Gestisce:
 * - Guardia singola istanza sullo stesso dispositivo (impedisce doppia esecuzione).
 * - Internazionalizzazione completa Italiano / Inglese con toggle bandierina.
 * - Pannello Impostazioni dedicato (Notifiche Push, Geolocalizzazione opzionale, stato Foglio Google).
 * - Caricamento dati da Google Apps Script con retry automatico, cache offline e guida recupero errori.
 * - Ricerca intelligente tollerante con suggerimenti cliccabili ed evidenziazione sicura.
 * - Barre giornaliere scorrevoli orizzontalmente per ogni zona (giorno corrente nella 3ª colonna).
 * - Preferiti salvati in localStorage + sincronizzazione automatica tag OneSignal.
 */

import {
  CONFIG,
  isAppsScriptConfigured,
  isDirectSheetConfigured,
  isOfficialSheetConfigured
} from './config.js?v=21';
import {
  getLang,
  loadSavedLang,
  localizeDateLabel,
  localizeWeekdayShort,
  setLang,
  t
} from './i18n.js?v=21';
import { fetchGoogleSheetSchedule } from './sheets.js?v=21';
import { getMockScheduleData } from './mock-data.js?v=21';
import { buildSearchIndex, searchZones } from './search.js?v=21';
import { initSingleInstanceGuard } from './single-instance.js?v=21';
import {
  detectCurrentLocation,
  isGeolocationSupported,
  loadGeolocationEnabled,
  saveGeolocationEnabled
} from './geolocation.js?v=21';
import {
  clearAppNotificationBadge,
  getLastNotificationSentAt,
  getPushState,
  initPushAndServiceWorker,
  isIOSDevice,
  isIOSNonStandalone,
  isMacSafari,
  isStandaloneMode,
  sendDeviceNotification,
  syncZoneTags,
  togglePushNotifications
} from './push.js?v=21';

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

const appState = {
  hasBooted: false,
  instanceGuard: null,
  blockedReason: null,
  schedule: null,
  searchIndex: [],
  sourceMode: 'loading', // 'live' | 'demo' | 'offline-cache' | 'error'
  cachedAt: null,
  lastError: null,
  showRecoveryPanel: false,
  settingsOpen: false,
  favorites: [],
  activeView: 'favorites', // 'favorites' | 'all'
  searchQuery: '',
  hideSuggestionsForQuery: '',
  deferredInstallPrompt: null,
  isRefreshing: false,
  deliveryDayAlertEnabled: false,
  geo: {
    supported: false,
    enabled: false,
    isLocating: false,
    lastResult: null
  },
  update: {
    status: 'idle', // 'idle' | 'checking' | 'up_to_date' | 'available' | 'offline'
    latestVersion: null,
    latestNotes: null,
    bannerDismissed: false,
    lastCheckedAt: 0
  }
};

const dom = {};
let toastTimer = null;
let resizeTimer = null;
let lastViewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
let appWasHidden = false;

// Cattura subito beforeinstallprompt/appinstalled al caricamento del modulo
// (prima del controllo asincrono di singola istanza) per non perdere mai il prompt su PC e tablet Android.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    appState.deferredInstallPrompt = event;
    renderInstallStatusUI();
  });

  window.addEventListener('appinstalled', () => {
    appState.deferredInstallPrompt = null;
    renderInstallStatusUI();
    showToast(t('toastInstalled'));
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  cacheDomElements();
  setLang(loadSavedLang());
  initTheme();
  applyStaticTranslations();
  bindDuplicateOverlayEvents();

  appState.instanceGuard = await initSingleInstanceGuard({
    storageKey: CONFIG.STORAGE_KEYS.SINGLE_INSTANCE,
    onBlocked: (reason) => {
      appState.blockedReason = reason;
      showDuplicateInstanceOverlay(reason);
    },
    onActivated: () => {
      appState.blockedReason = null;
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
    loadScheduleData();
    return;
  }

  appState.hasBooted = true;
  appState.favorites = loadFavorites();
  appState.deliveryDayAlertEnabled = loadDeliveryDayAlertEnabled();
  appState.activeView = appState.favorites.length > 0 ? 'favorites' : 'all';

  bindEvents();
  initGeolocationUI();
  setupInstallGuidance();
  setupOfficialSheetLink();

  loadScheduleData();
  // Azzera subito eventuale badge residuo di notifiche precedenti all'apertura dell'app
  clearAppNotificationBadge({ closeActiveNotifications: false });
  initPushAndServiceWorker({
    onStatusChange: renderPushControls,
    initialTagKeys: getFavoriteTagKeys()
  }).then(async () => {
    // Rimuove eventuali notifiche già presenti da prima dell'apertura senza toccare
    // eventuali notifiche appena inviate in questa stessa sessione
    if (Date.now() - getLastNotificationSentAt() > 4000) {
      await clearAppNotificationBadge({ closeActiveNotifications: true });
    }
    await checkAndSendDeliveryDayNotifications();
  });

  // Controllo aggiornamenti app in background (non blocca l'avvio)
  initServiceWorkerUpdateWatch();
  setTimeout(() => {
    checkForAppUpdate({ manual: false });
  }, 2200);
}

/* ============================================================================
 * INIZIALIZZAZIONE DOM & EVENTI
 * ========================================================================== */

function cacheDomElements() {
  dom.appShell = document.querySelector('.app-shell');

  dom.brandTitle = document.getElementById('brand-title');
  dom.lastUpdateLabel = document.getElementById('last-update-label');
  dom.installBtn = document.getElementById('install-app-btn');
  dom.installLabel = document.getElementById('install-app-label');
  dom.langToggleBtn = document.getElementById('lang-toggle-btn');
  dom.langBtnCode = document.getElementById('lang-btn-code');
  dom.refreshBtn = document.getElementById('refresh-btn');
  dom.themeToggleBtn = document.getElementById('theme-toggle-btn');
  dom.settingsBtn = document.getElementById('settings-btn');

  dom.statusBanner = document.getElementById('status-banner');
  dom.statusBannerText = document.getElementById('status-banner-text');
  dom.statusBannerHelpBtn = document.getElementById('status-banner-help-btn');
  dom.sheetRecoveryPanel = document.getElementById('sheet-recovery-panel');

  dom.updateBanner = document.getElementById('update-banner');
  dom.updateBannerTitle = document.getElementById('update-banner-title');
  dom.updateBannerDesc = document.getElementById('update-banner-desc');
  dom.updateApplyBtn = document.getElementById('update-apply-btn');
  dom.updateDismissBtn = document.getElementById('update-dismiss-btn');

  dom.iosBanner = document.getElementById('ios-install-banner');
  dom.iosBannerTitle = document.getElementById('ios-banner-title');
  dom.iosBannerText = document.getElementById('ios-banner-text');
  dom.iosBannerClose = document.getElementById('ios-banner-close');

  dom.viewSwitcher = document.getElementById('view-switcher');
  dom.tabFavoritesBtn = document.getElementById('tab-favorites-btn');
  dom.tabFavoritesLabel = document.getElementById('tab-favorites-label');
  dom.tabFavoritesCount = document.getElementById('tab-favorites-count');
  dom.tabAllBtn = document.getElementById('tab-all-btn');
  dom.tabAllLabel = document.getElementById('tab-all-label');
  dom.tabAllCount = document.getElementById('tab-all-count');

  dom.favoritesSection = document.getElementById('favorites-section');
  dom.favoritesHeading = document.getElementById('favorites-heading');
  dom.favoritesCount = document.getElementById('favorites-count');
  dom.resetFavoritesBtn = document.getElementById('reset-favorites-btn');
  dom.favoritesContainer = document.getElementById('favorites-container');
  dom.favoritesGlobalCta = document.getElementById('favorites-global-cta');
  dom.browseAllZonesBtn = document.getElementById('browse-all-zones-btn');

  dom.allZonesSection = document.getElementById('all-zones-section');
  dom.allZonesHeading = document.getElementById('all-zones-heading');
  dom.zonesCount = document.getElementById('zones-count');
  dom.backToFavoritesBtn = document.getElementById('back-to-favorites-btn');
  dom.searchInput = document.getElementById('search-input');
  dom.searchClearBtn = document.getElementById('search-clear-btn');
  dom.searchHint = document.getElementById('search-hint');
  dom.searchSuggestions = document.getElementById('search-suggestions');
  dom.zonesContainer = document.getElementById('zones-container');

  // Modale Impostazioni
  dom.settingsModal = document.getElementById('settings-modal');
  dom.settingsHeading = document.getElementById('settings-heading');
  dom.settingsSubtitle = document.getElementById('settings-subtitle');
  dom.settingsCloseBtn = document.getElementById('settings-close-btn');

  dom.whatsappCardHeading = document.getElementById('whatsapp-card-heading');
  dom.whatsappCardDesc = document.getElementById('whatsapp-card-desc');
  dom.shareWhatsappBtn = document.getElementById('share-whatsapp-btn');
  dom.shareWhatsappLabel = document.getElementById('share-whatsapp-label');

  dom.geoCard = document.getElementById('geo-card');
  dom.geoHeading = document.getElementById('geo-heading');
  dom.geoStatusBadge = document.getElementById('geo-status-badge');
  dom.geoDescription = document.getElementById('geo-description');
  dom.geoToggleBtn = document.getElementById('geo-toggle-btn');
  dom.geoDetectBtn = document.getElementById('geo-detect-btn');
  dom.geoResult = document.getElementById('geo-result');

  dom.pushCard = document.getElementById('push-card');
  dom.pushHeading = document.getElementById('push-heading');
  dom.pushStatusBadge = document.getElementById('push-status-badge');
  dom.pushDescription = document.getElementById('push-description');
  dom.pushToggleBtn = document.getElementById('push-toggle-btn');
  dom.pushTestBtn = document.getElementById('push-test-btn');
  dom.pushDeliveryDayCheckbox = document.getElementById('push-delivery-day-checkbox');
  dom.pushDeliveryDayLabel = document.getElementById('push-delivery-day-label');
  dom.pushDeliveryDayDesc = document.getElementById('push-delivery-day-desc');
  dom.pushDeniedGuide = document.getElementById('push-denied-guide');
  dom.pushDeniedTitle = document.getElementById('push-denied-title');
  dom.pushDeniedStep1 = document.getElementById('push-denied-step1');
  dom.pushDeniedStep2 = document.getElementById('push-denied-step2');
  dom.pushDeniedStep3 = document.getElementById('push-denied-step3');

  dom.installStatusCard = document.getElementById('install-status-card');
  dom.installStatusHeading = document.getElementById('install-status-heading');
  dom.installStatusBadge = document.getElementById('install-status-badge');
  dom.installStatusDesc = document.getElementById('install-status-desc');
  dom.settingsInstallBtn = document.getElementById('settings-install-btn');

  dom.sheetStatusCard = document.getElementById('sheet-status-card');
  dom.sheetStatusHeading = document.getElementById('sheet-status-heading');
  dom.sheetStatusBadge = document.getElementById('sheet-status-badge');
  dom.sheetStatusDesc = document.getElementById('sheet-status-desc');
  dom.settingsSheetNote = document.getElementById('settings-sheet-note');
  dom.officialSheetLink = document.getElementById('official-sheet-link');
  dom.sheetRetryBtn = document.getElementById('sheet-retry-btn');
  dom.sheetSettingsRecovery = document.getElementById('sheet-settings-recovery');

  dom.shareQrHeading = document.getElementById('share-qr-heading');
  dom.shareQrDesc = document.getElementById('share-qr-desc');
  dom.shareAppBtn = document.getElementById('share-app-btn');
  dom.downloadQrBtn = document.getElementById('download-qr-btn');

  dom.aboutDevHeading = document.getElementById('about-dev-heading');
  dom.aboutDevAuthor = document.getElementById('about-dev-author');
  dom.aboutPerm1 = document.getElementById('about-perm-1');
  dom.aboutPerm2 = document.getElementById('about-perm-2');
  dom.aboutPerm3 = document.getElementById('about-perm-3');
  dom.aboutIndependenceNotice = document.getElementById('about-independence-notice');

  dom.appVersionHeading = document.getElementById('app-version-heading');
  dom.appVersionBadge = document.getElementById('app-version-badge');
  dom.appVersionDesc = document.getElementById('app-version-desc');
  dom.settingsPwaMeta = document.getElementById('settings-pwa-meta');
  dom.settingsUpdateApplyBtn = document.getElementById('settings-update-apply-btn');
  dom.checkUpdatesBtn = document.getElementById('check-updates-btn');

  // Overlay singola istanza
  dom.duplicateOverlay = document.getElementById('duplicate-instance-overlay');
  dom.duplicateTitle = document.getElementById('duplicate-overlay-title');
  dom.duplicateDesc = document.getElementById('duplicate-overlay-desc');
  dom.duplicateNote = document.getElementById('duplicate-overlay-note');
  dom.duplicateTakeoverBtn = document.getElementById('duplicate-takeover-btn');
  dom.duplicateCloseBtn = document.getElementById('duplicate-close-btn');

  dom.toast = document.getElementById('toast');
}

function bindDuplicateOverlayEvents() {
  if (dom.duplicateTakeoverBtn) {
    dom.duplicateTakeoverBtn.addEventListener('click', async () => {
      if (!appState.instanceGuard) return;
      dom.duplicateTakeoverBtn.disabled = true;
      dom.duplicateTakeoverBtn.textContent = t('dupBtnActivating');
      const ok = await appState.instanceGuard.takeover();
      dom.duplicateTakeoverBtn.disabled = false;
      dom.duplicateTakeoverBtn.textContent =
        appState.blockedReason === 'taken_over' ? t('dupBtnBringBack') : t('dupBtnUseHere');
      if (!ok && dom.duplicateNote) {
        dom.duplicateNote.textContent = t('dupTakeoverFailNote');
        dom.duplicateNote.hidden = false;
      }
    });
  }

  if (dom.duplicateCloseBtn) {
    dom.duplicateCloseBtn.addEventListener('click', () => {
      window.close();
      if (dom.duplicateNote) {
        dom.duplicateNote.textContent = t('dupCloseManualNote');
        dom.duplicateNote.hidden = false;
      }
    });
  }
}

function showDuplicateInstanceOverlay(reason) {
  if (!dom.duplicateOverlay) return;

  if (reason === 'taken_over') {
    dom.duplicateTitle.textContent = t('dupTitleTakenOver');
    dom.duplicateDesc.textContent = t('dupDescTakenOver');
    dom.duplicateTakeoverBtn.textContent = t('dupBtnBringBack');
  } else {
    dom.duplicateTitle.textContent = t('dupTitleAlreadyOpen');
    dom.duplicateDesc.textContent = t('dupDescAlreadyOpen');
    dom.duplicateTakeoverBtn.textContent = t('dupBtnUseHere');
  }

  dom.duplicateCloseBtn.textContent = t('dupBtnClose');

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
  dom.langToggleBtn.addEventListener('click', toggleLanguage);
  dom.themeToggleBtn.addEventListener('click', toggleTheme);

  dom.refreshBtn.addEventListener('click', () => {
    loadScheduleData({ forceRefresh: true });
  });

  dom.settingsBtn.addEventListener('click', openSettingsModal);
  dom.installBtn.addEventListener('click', handleInstallClick);
  if (dom.settingsInstallBtn) {
    dom.settingsInstallBtn.addEventListener('click', handleInstallClick);
  }
  if (dom.shareAppBtn) {
    dom.shareAppBtn.addEventListener('click', handleShareApp);
  }
  if (dom.checkUpdatesBtn) {
    dom.checkUpdatesBtn.addEventListener('click', () => {
      checkForAppUpdate({ manual: true });
    });
  }
  if (dom.updateDismissBtn) {
    dom.updateDismissBtn.addEventListener('click', () => {
      appState.update.bannerDismissed = true;
      renderAppVersionUI();
    });
  }

  dom.iosBannerClose.addEventListener('click', () => {
    dom.iosBanner.hidden = true;
    try {
      localStorage.setItem(CONFIG.STORAGE_KEYS.IOS_BANNER_DISMISSED, '1');
    } catch {
      // Ignora errori localStorage
    }
  });

  dom.pushToggleBtn.addEventListener('click', handlePushToggle);
  if (dom.pushTestBtn) {
    dom.pushTestBtn.addEventListener('click', handlePushTestSend);
  }
  if (dom.pushDeliveryDayCheckbox) {
    dom.pushDeliveryDayCheckbox.addEventListener('change', handleDeliveryDayAlertToggle);
  }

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

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && appState.settingsOpen) {
      closeSettingsModal();
    }
  });

  // Delega eventi centralizzata
  document.addEventListener('click', (event) => {
    const closeSettingsTarget = event.target.closest('[data-action="close-settings"]');
    if (closeSettingsTarget) {
      closeSettingsModal();
      return;
    }

    const openSettingsTarget = event.target.closest('[data-action="open-settings"]');
    if (openSettingsTarget) {
      openSettingsModal();
      return;
    }

    const toggleRecoveryBtn = event.target.closest('[data-action="toggle-sheet-recovery"]');
    if (toggleRecoveryBtn) {
      appState.showRecoveryPanel = !appState.showRecoveryPanel;
      renderSheetRecoveryPanel();
      return;
    }

    const scrollWeekBtn = event.target.closest('[data-action="scroll-week"]');
    if (scrollWeekBtn) {
      const dir = Number(scrollWeekBtn.dataset.dir || 1);
      const wrap = scrollWeekBtn.closest('.week-strip-wrap');
      const strip = wrap ? wrap.querySelector('.week-grid') : null;
      if (strip) {
        const step = measurePillStep(strip);
        strip.scrollBy({ left: dir * step * 2, behavior: 'smooth' });
      }
      return;
    }

    const suggestionBtn = event.target.closest('[data-action="select-suggestion"]');
    if (suggestionBtn) {
      const label = suggestionBtn.dataset.suggestionLabel || '';
      const zoneId = suggestionBtn.dataset.zoneId || '';
      if (label) {
        applySearchAndSpotlight(label, zoneId, true);
      }
      return;
    }

    const geoApplyBtn = event.target.closest('[data-action="geo-apply-search"]');
    if (geoApplyBtn) {
      const queryText = geoApplyBtn.dataset.geoQuery || '';
      const zoneId = geoApplyBtn.dataset.zoneId || '';
      if (appState.settingsOpen) {
        closeSettingsModal();
      }
      if (queryText) {
        applySearchAndSpotlight(queryText, zoneId, Boolean(zoneId));
      }
      return;
    }

    const switchViewBtn = event.target.closest('[data-action="switch-view"]');
    if (switchViewBtn) {
      const targetView = switchViewBtn.dataset.view === 'all' ? 'all' : 'favorites';
      setActiveView(targetView, { scrollToTop: true });
      return;
    }

    const resetFavsBtn = event.target.closest('[data-action="reset-favorites"]');
    if (resetFavsBtn) {
      resetFavoriteZones();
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

    const retryBtn = event.target.closest('[data-action="retry-load"]');
    if (retryBtn) {
      loadScheduleData({ forceRefresh: true });
      return;
    }

    const applyUpdateBtn = event.target.closest('[data-action="apply-app-update"]');
    if (applyUpdateBtn) {
      applyAppUpdate();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      appWasHidden = true;
      return;
    }

    if (document.visibilityState === 'visible') {
      const returnedFromBackground = appWasHidden;
      appWasHidden = false;
      checkForAppUpdate({ manual: false });
      if (returnedFromBackground) {
        clearAppNotificationBadge({ closeActiveNotifications: true }).then(() => {
          checkAndSendDeliveryDayNotifications();
        });
      } else {
        checkAndSendDeliveryDayNotifications();
      }
    }
  });

  window.addEventListener('focus', () => {
    if (!appWasHidden && Date.now() - getLastNotificationSentAt() > 4000) {
      clearAppNotificationBadge({ closeActiveNotifications: true });
    }
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      clearAppNotificationBadge({ closeActiveNotifications: true });
    }
  });

  window.addEventListener('online', () => {
    showToast(t('toastOnlineRefresh'));
    loadScheduleData({ forceRefresh: true });
  });

  window.addEventListener('offline', () => {
    if (appState.schedule) {
      renderStatusBanner('offline', appState.cachedAt || appState.schedule.updatedAt);
      renderSheetStatusCard();
    }
  });

  // Riallinea la 3ª colonna (Oggi) su rotazione tablet o ridimensionamento finestra PC
  const handleViewportChange = () => {
    const currentWidth = window.innerWidth;
    if (currentWidth === lastViewportWidth) return;
    lastViewportWidth = currentWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      alignWeekStripsToToday(dom.favoritesContainer);
      alignWeekStripsToToday(dom.zonesContainer);
    }, 160);
  };
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', () => {
    lastViewportWidth = 0;
    handleViewportChange();
  });
}

function applySearchAndSpotlight(queryText, zoneId, hideSuggestions) {
  appState.activeView = 'all';
  appState.searchQuery = queryText;
  appState.hideSuggestionsForQuery = hideSuggestions ? queryText : '';
  dom.searchInput.value = queryText;
  dom.searchClearBtn.hidden = false;
  renderViewMode();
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

/* ============================================================================
 * LINGUA (ITALIANO / INGLESE) & MODALE IMPOSTAZIONI
 * ========================================================================== */

function toggleLanguage() {
  const next = getLang() === 'it' ? 'en' : 'it';
  setLang(next);
  applyStaticTranslations();
  renderAll();
  renderCurrentBannerState();
  renderSheetRecoveryPanel();
  renderSheetStatusCard();
  showToast(t('toastLangChanged'));
}

function applyStaticTranslations() {
  const lang = getLang();
  document.title = t('appTitle');

  if (dom.brandTitle) dom.brandTitle.textContent = t('appTitle');
  if (dom.installLabel) dom.installLabel.textContent = t('installApp');

  if (dom.langToggleBtn) {
    dom.langToggleBtn.dataset.lang = lang;
    dom.langToggleBtn.setAttribute('aria-label', t('langSwitchAria'));
    dom.langToggleBtn.setAttribute('title', t('langSwitchTitle'));
  }
  if (dom.langBtnCode) {
    dom.langBtnCode.textContent = lang.toUpperCase();
  }

  if (dom.refreshBtn) {
    dom.refreshBtn.setAttribute('aria-label', t('refreshAria'));
    dom.refreshBtn.setAttribute('title', t('refreshTitle'));
  }
  if (dom.settingsBtn) {
    dom.settingsBtn.setAttribute('aria-label', t('settingsAria'));
    dom.settingsBtn.setAttribute('title', t('settingsTitle'));
  }

  updateThemeButtonLabels();

  if (dom.statusBannerHelpBtn) {
    dom.statusBannerHelpBtn.textContent = t('sheetHelpBtn');
  }
  if (dom.iosBannerTitle) dom.iosBannerTitle.textContent = t('iosTitle');
  if (dom.iosBannerText) dom.iosBannerText.innerHTML = t('iosTextHtml');
  if (dom.iosBannerClose) dom.iosBannerClose.setAttribute('aria-label', t('iosCloseAria'));

  if (dom.tabFavoritesLabel) dom.tabFavoritesLabel.textContent = t('favoritesTitle');
  if (dom.tabAllLabel) dom.tabAllLabel.textContent = t('allZonesTabLabel');
  if (dom.favoritesHeading) dom.favoritesHeading.textContent = t('favoritesTitle');
  if (dom.resetFavoritesBtn) dom.resetFavoritesBtn.textContent = t('resetFavoritesBtn');
  if (dom.browseAllZonesBtn) dom.browseAllZonesBtn.textContent = t('browseOtherZonesBtn');
  if (dom.backToFavoritesBtn) dom.backToFavoritesBtn.textContent = t('backToFavoritesBtn');
  if (dom.allZonesHeading) dom.allZonesHeading.textContent = t('searchSectionTitle');
  if (dom.searchInput) {
    dom.searchInput.placeholder = t('searchPlaceholder');
    dom.searchInput.setAttribute('aria-label', t('searchAria'));
  }
  if (dom.searchClearBtn) dom.searchClearBtn.setAttribute('aria-label', t('searchClearAria'));
  if (dom.searchHint) dom.searchHint.innerHTML = t('searchHintHtml');

  const whatsappHref = buildWhatsappShareUrl();

  // Impostazioni
  if (dom.settingsHeading) dom.settingsHeading.textContent = t('settingsHeading');
  if (dom.settingsSubtitle) dom.settingsSubtitle.textContent = t('settingsSubtitle');
  if (dom.settingsCloseBtn) {
    dom.settingsCloseBtn.textContent = t('settingsCloseBtn');
    dom.settingsCloseBtn.setAttribute('aria-label', t('settingsCloseAria'));
  }
  if (dom.whatsappCardHeading) dom.whatsappCardHeading.textContent = t('shareWhatsappBtn');
  if (dom.whatsappCardDesc) dom.whatsappCardDesc.textContent = t('shareWhatsappCardDesc');
  if (dom.shareWhatsappBtn) dom.shareWhatsappBtn.href = whatsappHref;
  if (dom.shareWhatsappLabel) dom.shareWhatsappLabel.textContent = t('shareWhatsappBtn');

  if (dom.pushHeading) dom.pushHeading.textContent = t('pushTitle');
  if (dom.pushTestBtn) dom.pushTestBtn.textContent = t('pushBtnTest');
  if (dom.pushDeliveryDayLabel) dom.pushDeliveryDayLabel.textContent = t('pushDeliveryDayLabel');
  if (dom.pushDeniedTitle) dom.pushDeniedTitle.textContent = t('pushDeniedGuideTitle');
  if (dom.pushDeniedStep1) dom.pushDeniedStep1.textContent = t('pushDeniedStep1');
  if (dom.pushDeniedStep2) dom.pushDeniedStep2.innerHTML = t('pushDeniedStep2Html');
  if (dom.pushDeniedStep3) dom.pushDeniedStep3.textContent = t('pushDeniedStep3');

  if (dom.geoHeading) dom.geoHeading.textContent = t('geoTitle');

  if (dom.installStatusHeading) dom.installStatusHeading.textContent = t('installCardTitle');
  if (dom.settingsInstallBtn) dom.settingsInstallBtn.textContent = t('installApp');
  if (dom.sheetStatusHeading) dom.sheetStatusHeading.textContent = t('sheetStatusTitle');
  if (dom.sheetRetryBtn) dom.sheetRetryBtn.textContent = t('sheetRetryBtn');
  if (dom.settingsSheetNote) {
    const linkEl = dom.officialSheetLink;
    dom.settingsSheetNote.textContent = `${t('footerNote')} `;
    if (linkEl) {
      linkEl.textContent = t('footerOfficialLink');
      dom.settingsSheetNote.appendChild(linkEl);
    }
  }
  if (dom.shareQrHeading) dom.shareQrHeading.textContent = t('shareCardTitle');
  if (dom.shareQrDesc) dom.shareQrDesc.textContent = t('shareCardDesc');
  if (dom.shareAppBtn) dom.shareAppBtn.textContent = t('shareLinkBtn');
  if (dom.downloadQrBtn) dom.downloadQrBtn.textContent = t('shareDownloadQrBtn');
  if (dom.aboutDevHeading) dom.aboutDevHeading.textContent = t('aboutHeading');
  if (dom.aboutDevAuthor) dom.aboutDevAuthor.innerHTML = t('aboutAuthorHtml');
  if (dom.aboutPerm1) dom.aboutPerm1.textContent = t('aboutPerm1');
  if (dom.aboutPerm2) dom.aboutPerm2.textContent = t('aboutPerm2');
  if (dom.aboutPerm3) dom.aboutPerm3.textContent = t('aboutPerm3');
  if (dom.aboutIndependenceNotice) {
    dom.aboutIndependenceNotice.innerHTML = t('independenceDisclaimerHtml');
  }
  if (dom.appVersionHeading) dom.appVersionHeading.textContent = t('versionCardTitle');
  if (dom.appVersionBadge) dom.appVersionBadge.textContent = formatDisplayVersion();
  if (dom.settingsPwaMeta) dom.settingsPwaMeta.textContent = t('footerMeta');
  if (dom.updateDismissBtn) dom.updateDismissBtn.setAttribute('aria-label', t('updateDismissAria'));
  renderInstallStatusUI();
  renderAppVersionUI();
}

function openSettingsModal() {
  if (!dom.settingsModal) return;
  appState.settingsOpen = true;
  renderGeolocationUI();
  renderPushControls(getPushState());
  renderInstallStatusUI();
  renderSheetStatusCard();
  renderAppVersionUI();
  dom.settingsModal.hidden = false;
  document.body.classList.add('is-modal-open');
  if (dom.settingsCloseBtn) {
    dom.settingsCloseBtn.focus();
  }
}

function closeSettingsModal() {
  if (!dom.settingsModal) return;
  appState.settingsOpen = false;
  dom.settingsModal.hidden = true;
  document.body.classList.remove('is-modal-open');
  if (dom.settingsBtn) {
    dom.settingsBtn.focus();
  }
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
  updateThemeButtonLabels();
}

function updateThemeButtonLabels() {
  if (!dom.themeToggleBtn) return;
  const isLight = document.documentElement.dataset.theme === 'light';
  dom.themeToggleBtn.setAttribute(
    'aria-label',
    isLight ? t('themeToDarkAria') : t('themeToLightAria')
  );
  dom.themeToggleBtn.setAttribute(
    'title',
    isLight ? t('themeToDarkTitle') : t('themeToLightTitle')
  );
}

/* ============================================================================
 * INSTALLAZIONE PWA (ANDROID & IOS)
 * ========================================================================== */

function setupInstallGuidance() {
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
    dom.iosBanner.hidden = true;
  }

  renderInstallStatusUI();
}

function renderInstallStatusUI() {
  const standalone = isStandaloneMode();
  const canPrompt = Boolean(appState.deferredInstallPrompt) && !standalone;

  if (dom.installBtn) {
    dom.installBtn.hidden = !canPrompt;
  }

  if (!dom.installStatusCard) return;

  if (standalone) {
    dom.installStatusBadge.textContent = t('installBadgeInstalled');
    dom.installStatusBadge.className = 'status-pill status-pill--active';
    dom.installStatusDesc.textContent = t('installDescInstalled');
    if (dom.settingsInstallBtn) dom.settingsInstallBtn.hidden = true;
  } else if (canPrompt) {
    dom.installStatusBadge.textContent = t('installBadgeReady');
    dom.installStatusBadge.className = 'status-pill status-pill--info';
    dom.installStatusDesc.textContent = t('installDescReady');
    if (dom.settingsInstallBtn) {
      dom.settingsInstallBtn.textContent = t('installApp');
      dom.settingsInstallBtn.hidden = false;
    }
  } else if (isIOSDevice()) {
    dom.installStatusBadge.textContent = t('installBadgeIos');
    dom.installStatusBadge.className = 'status-pill status-pill--info';
    dom.installStatusDesc.textContent = t('installDescIos');
    if (dom.settingsInstallBtn) dom.settingsInstallBtn.hidden = true;
  } else if (isMacSafari()) {
    dom.installStatusBadge.textContent = t('installBadgeMac');
    dom.installStatusBadge.className = 'status-pill status-pill--info';
    dom.installStatusDesc.textContent = t('installDescMacSafari');
    if (dom.settingsInstallBtn) dom.settingsInstallBtn.hidden = true;
  } else {
    dom.installStatusBadge.textContent = t('installBadgeBrowser');
    dom.installStatusBadge.className = 'status-pill status-pill--neutral';
    dom.installStatusDesc.textContent = t('installDescManual');
    if (dom.settingsInstallBtn) dom.settingsInstallBtn.hidden = true;
  }
}

async function handleInstallClick() {
  if (!appState.deferredInstallPrompt) return;

  try {
    appState.deferredInstallPrompt.prompt();
    const choice = await appState.deferredInstallPrompt.userChoice;
    if (choice && choice.outcome === 'accepted') {
      appState.deferredInstallPrompt = null;
    }
  } catch (err) {
    console.warn('[PWA] Prompt di installazione interrotto:', err);
  } finally {
    renderInstallStatusUI();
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

function getDynamicAppUrl() {
  if (
    typeof window !== 'undefined' &&
    window.location &&
    /^https?:$/i.test(window.location.protocol)
  ) {
    try {
      return new URL('./', window.location.href).href;
    } catch {
      // Fallback sotto
    }
  }
  return 'https://eddizor.github.io/turni-idrici-raffadali/';
}

function buildWhatsappShareUrl() {
  const appUrl = getDynamicAppUrl();
  const message = t('shareWhatsappText', { url: appUrl });
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
}

async function handleShareApp() {
  const shareUrl = getDynamicAppUrl();
  const shareData = {
    title: t('appTitle'),
    text: `${t('appTitle')} — ${t('shareCardDesc')}`,
    url: shareUrl
  };

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(shareData);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return;
      }
    }
  }

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(shareUrl);
      showToast(t('toastLinkCopied'));
      return;
    }
  } catch {
    // Fallback sotto
  }

  window.prompt(t('shareLinkBtn'), shareUrl);
}

/* ============================================================================
 * VERSIONE APP & NOTIFICA AGGIORNAMENTI AUTOMATICI
 * ========================================================================== */

const UPDATE_CHECK_THROTTLE_MS = 15 * 60 * 1000;

/**
 * Formatta la versione mostrata all'utente: finché la release è in beta,
 * accoda automaticamente il numero di beta/build (es. "V1.0.0 beta 19").
 */
function formatDisplayVersion(version = CONFIG.APP_VERSION, build = CONFIG.APP_BUILD) {
  const base = String(version || '').trim();
  const buildNum = Number(build || 0);
  if (buildNum > 0 && /\bbeta\b/i.test(base) && !/\bbeta\s+\d+/i.test(base)) {
    return `${base} ${buildNum}`;
  }
  return base;
}

function initServiceWorkerUpdateWatch() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker
    .getRegistration('./')
    .then((reg) => {
      if (!reg) return;

      if (reg.waiting && navigator.serviceWorker.controller) {
        appState.update.status = 'available';
        appState.update.bannerDismissed = false;
        renderAppVersionUI();
        checkForAppUpdate({ manual: false, ignoreThrottle: true });
      }

      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            appState.update.status = 'available';
            appState.update.bannerDismissed = false;
            renderAppVersionUI();
            checkForAppUpdate({ manual: false, ignoreThrottle: true });
          }
        });
      });
    })
    .catch(() => {
      // Non bloccante
    });
}

async function checkForAppUpdate({ manual = false, ignoreThrottle = false } = {}) {
  const now = Date.now();
  if (
    !manual &&
    !ignoreThrottle &&
    appState.update.lastCheckedAt > 0 &&
    now - appState.update.lastCheckedAt < UPDATE_CHECK_THROTTLE_MS
  ) {
    return;
  }

  if (appState.update.status === 'checking') {
    return;
  }

  const prevStatus = appState.update.status;
  appState.update.status = 'checking';
  renderAppVersionUI();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`./version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const remote = await response.json();
    appState.update.lastCheckedAt = Date.now();

    const remoteBuild = Number(remote?.build || 0);
    const remoteVersion = String(remote?.version || '').trim();
    const hasNewerBuild = remoteBuild > CONFIG.APP_BUILD;
    const hasDifferentVersion =
      remoteVersion !== '' && remoteVersion !== CONFIG.APP_VERSION && remoteBuild >= CONFIG.APP_BUILD;

    if (hasNewerBuild || hasDifferentVersion || prevStatus === 'available') {
      const formattedRemote = remoteVersion
        ? formatDisplayVersion(remoteVersion, remoteBuild)
        : appState.update.latestVersion;
      appState.update.status = 'available';
      appState.update.latestVersion = formattedRemote || appState.update.latestVersion;
      appState.update.latestNotes = remote?.notes || null;
      appState.update.bannerDismissed = false;
      renderAppVersionUI();
      if (manual) {
        showToast(
          t('toastUpdateFound', {
            version: appState.update.latestVersion || formatDisplayVersion()
          })
        );
      }
      return;
    }

    appState.update.status = 'up_to_date';
    renderAppVersionUI();

    if (manual) {
      // Forza anche il controllo del Service Worker in background
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration('./')
          .then((reg) => reg && reg.update())
          .catch(() => {});
      }
      showToast(t('toastUpToDate', { version: formatDisplayVersion() }));
    }
  } catch {
    appState.update.status = prevStatus === 'available' ? 'available' : 'offline';
    renderAppVersionUI();
    if (manual) {
      showToast(t('toastUpdateCheckOffline'));
    }
  } finally {
    clearTimeout(timer);
  }
}

async function applyAppUpdate() {
  if (dom.updateApplyBtn) {
    dom.updateApplyBtn.disabled = true;
    dom.updateApplyBtn.textContent = t('updateApplyingBtn');
  }
  if (dom.settingsUpdateApplyBtn) {
    dom.settingsUpdateApplyBtn.disabled = true;
    dom.settingsUpdateApplyBtn.textContent = t('updateApplyingBtn');
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('turni-idrici-raffadali-'))
          .map((k) => caches.delete(k))
      );
    }

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('./');
      if (reg) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        await reg.update().catch(() => {});
      }
    }
  } catch {
    // Procede comunque con il ricaricamento
  }

  window.location.reload();
}

function renderAppVersionUI() {
  const { status, latestVersion, latestNotes, bannerDismissed } = appState.update;
  const lang = getLang();

  // Banner principale in cima alla pagina
  if (dom.updateBanner) {
    const showBanner = status === 'available' && !bannerDismissed;
    dom.updateBanner.hidden = !showBanner;

    if (showBanner) {
      dom.updateBannerTitle.textContent = latestVersion
        ? t('updateBannerTitle', { version: latestVersion })
        : t('updateBannerTitleGeneric');
      const customNote = latestNotes && latestNotes[lang] ? latestNotes[lang] : null;
      dom.updateBannerDesc.textContent = customNote || t('updateBannerDesc');
      if (dom.updateApplyBtn) {
        dom.updateApplyBtn.disabled = false;
        dom.updateApplyBtn.textContent = t('updateApplyBtn');
      }
    }
  }

  // Card versione nelle Impostazioni
  if (!dom.appVersionDesc || !dom.checkUpdatesBtn) return;

  const currentDisplayVersion = formatDisplayVersion();

  if (dom.appVersionBadge) {
    dom.appVersionBadge.textContent = currentDisplayVersion;
  }

  if (status === 'checking') {
    dom.appVersionDesc.textContent = t('versionChecking');
    dom.checkUpdatesBtn.disabled = true;
    dom.checkUpdatesBtn.textContent = t('versionCheckingBtn');
    if (dom.settingsUpdateApplyBtn) dom.settingsUpdateApplyBtn.hidden = true;
  } else if (status === 'available') {
    dom.appVersionDesc.textContent = t('versionUpdateAvailable', {
      version: latestVersion || 'nuova'
    });
    dom.checkUpdatesBtn.disabled = false;
    dom.checkUpdatesBtn.textContent = t('versionCheckBtn');
    if (dom.settingsUpdateApplyBtn) {
      dom.settingsUpdateApplyBtn.hidden = false;
      dom.settingsUpdateApplyBtn.disabled = false;
      dom.settingsUpdateApplyBtn.textContent = t('updateApplyBtn');
    }
  } else if (status === 'offline') {
    dom.appVersionDesc.textContent = t('versionUpdateOffline');
    dom.checkUpdatesBtn.disabled = false;
    dom.checkUpdatesBtn.textContent = t('versionCheckBtn');
    if (dom.settingsUpdateApplyBtn) dom.settingsUpdateApplyBtn.hidden = true;
  } else {
    dom.appVersionDesc.textContent = t('versionUpToDate', {
      version: currentDisplayVersion
    });
    dom.checkUpdatesBtn.disabled = false;
    dom.checkUpdatesBtn.textContent = t('versionCheckBtn');
    if (dom.settingsUpdateApplyBtn) dom.settingsUpdateApplyBtn.hidden = true;
  }
}

/* ============================================================================
 * CARICAMENTO DATI, RETRY AUTOMATICO, CACHE LOCALE & RECUPERO ERRORI FOGLIO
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
    const hasAppsScript = isAppsScriptConfigured();
    const hasDirectSheet = isDirectSheetConfigured();

    if (!hasAppsScript && !hasDirectSheet) {
      if (CONFIG.DEMO_MODE_IF_UNCONFIGURED) {
        const mockData = getMockScheduleData();
        appState.schedule = mockData;
        appState.sourceMode = 'demo';
        appState.cachedAt = mockData.updatedAt;
        appState.lastError = null;
        appState.showRecoveryPanel = false;
        renderAll();
        renderStatusBanner('demo');
        renderSheetRecoveryPanel();
        renderSheetStatusCard();
        checkAndSendDeliveryDayNotifications();
        if (forceRefresh) {
          showToast(t('toastDemoRefreshed'));
        }
        return;
      }

      throw new Error('Nessuna sorgente foglio Google configurata in js/config.js.');
    }

    // Caricamento live: Apps Script (se configurato) con failover automatico su lettura diretta del foglio Google pubblico
    const loadLiveOnce = async () => {
      if (hasAppsScript) {
        try {
          const appsData = await fetchWithTimeout(CONFIG.APPS_SCRIPT_URL, CONFIG.FETCH_TIMEOUT_MS);
          if (appsData && !appsData.error && Array.isArray(appsData.zones) && appsData.zones.length > 0) {
            return appsData;
          }
          throw new Error(appsData?.message || 'Formato JSON non valido da Apps Script.');
        } catch (appsErr) {
          if (hasDirectSheet) {
            console.warn('[Dati] Apps Script non disponibile, failover su lettura diretta Foglio Google:', appsErr);
            return await fetchGoogleSheetSchedule(
              CONFIG.SHEET_ID,
              CONFIG.SHEET_GID,
              CONFIG.FETCH_TIMEOUT_MS
            );
          }
          throw appsErr;
        }
      }

      return await fetchGoogleSheetSchedule(
        CONFIG.SHEET_ID,
        CONFIG.SHEET_GID,
        CONFIG.FETCH_TIMEOUT_MS
      );
    };

    let data;
    try {
      data = await loadLiveOnce();
    } catch {
      // 1 retry automatico silenzioso dopo 1,5s su errori di rete transitori
      await new Promise((r) => setTimeout(r, 1500));
      data = await loadLiveOnce();
    }

    if (!data || data.error || !Array.isArray(data.zones) || data.zones.length === 0) {
      throw new Error(data?.message || 'Formato dati non valido ricevuto dal foglio Google.');
    }

    const previousCached = loadCachedSchedule()?.data || null;

    appState.schedule = data;
    appState.sourceMode = 'live';
    appState.cachedAt = new Date().toISOString();
    appState.lastError = null;
    appState.showRecoveryPanel = false;
    saveCachedSchedule(data);

    renderAll();
    renderStatusBanner(navigator.onLine ? 'none' : 'offline', appState.cachedAt);
    renderSheetRecoveryPanel();
    renderSheetStatusCard();

    if (previousCached && !previousCached.isDemo) {
      notifyFavoriteScheduleChanges(previousCached, data);
    }
    checkAndSendDeliveryDayNotifications();

    if (forceRefresh) {
      showToast(t('toastLiveRefreshed'));
    }
  } catch (err) {
    console.warn('[Dati] Impossibile caricare dati live dal foglio Google:', err);
    appState.lastError = err && err.message ? err.message : String(err);

    const cached = loadCachedSchedule();
    if (cached && cached.data && !cached.data.isDemo && Array.isArray(cached.data.zones) && cached.data.zones.length > 0) {
      appState.schedule = cached.data;
      appState.sourceMode = 'offline-cache';
      appState.cachedAt = cached.savedAt || cached.data.updatedAt;
      renderAll();
      renderStatusBanner('offline', appState.cachedAt);
      renderSheetRecoveryPanel();
      renderSheetStatusCard();
      checkAndSendDeliveryDayNotifications();
      if (forceRefresh) {
        showToast(t('toastOfflineFallback'));
      }
    } else {
      appState.sourceMode = 'error';
      appState.showRecoveryPanel = true;
      renderErrorState();
      renderStatusBanner('error');
      renderSheetRecoveryPanel();
      renderSheetStatusCard();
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
      throw new Error(`HTTP ${response.status}`);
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
  const wasEmpty = appState.favorites.length === 0;
  const index = appState.favorites.indexOf(zoneId);
  const zoneObj = appState.schedule?.zones?.find((z) => z.id === zoneId);
  const label = zoneObj ? zoneObj.name : zoneId.replace(/_/g, ' ');

  if (index === -1) {
    appState.favorites.push(zoneId);
    showToast(t('toastFavAdded', { name: label }));
    // Alla prima scelta della propria zona, passa subito alla vista dedicata pulita
    if (wasEmpty) {
      appState.activeView = 'favorites';
      appState.searchQuery = '';
      appState.hideSuggestionsForQuery = '';
      if (dom.searchInput) dom.searchInput.value = '';
      if (dom.searchClearBtn) dom.searchClearBtn.hidden = true;
    }
  } else {
    appState.favorites.splice(index, 1);
    showToast(t('toastFavRemoved', { name: label }));
    if (appState.favorites.length === 0) {
      appState.activeView = 'all';
    }
  }

  saveFavorites(appState.favorites);
  renderFavorites();
  renderAllZones();
  renderViewMode();
  renderGeolocationUI();
  renderPushControls(getPushState());

  if (wasEmpty && appState.favorites.length === 1) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  await syncZoneTags(getFavoriteTagKeys());
  if (index === -1) {
    checkAndSendDeliveryDayNotifications();
  }
}

async function resetFavoriteZones() {
  if (appState.favorites.length === 0) return;

  appState.favorites = [];
  appState.activeView = 'all';
  appState.searchQuery = '';
  appState.hideSuggestionsForQuery = '';
  if (dom.searchInput) dom.searchInput.value = '';
  if (dom.searchClearBtn) dom.searchClearBtn.hidden = true;

  saveFavorites([]);
  renderFavorites();
  renderAllZones();
  renderViewMode();
  renderGeolocationUI();
  renderPushControls(getPushState());
  showToast(t('toastFavoritesReset'));

  window.scrollTo({ top: 0, behavior: 'smooth' });
  await syncZoneTags([]);
}

function setActiveView(view, { scrollToTop = false } = {}) {
  appState.activeView =
    view === 'favorites' && appState.favorites.length > 0 ? 'favorites' : 'all';
  renderViewMode();

  if (appState.activeView === 'favorites') {
    alignWeekStripsToToday(dom.favoritesContainer);
  } else {
    alignWeekStripsToToday(dom.zonesContainer);
  }

  if (scrollToTop) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function renderViewMode() {
  const totalZones = appState.schedule?.zones?.length || 0;
  const favCount = appState.favorites.length;
  const hasFavorites = favCount > 0;

  if (dom.tabFavoritesCount) dom.tabFavoritesCount.textContent = `${favCount}`;
  if (dom.tabAllCount) dom.tabAllCount.textContent = totalZones > 0 ? `${totalZones}` : '—';

  if (!hasFavorites) {
    appState.activeView = 'all';
    if (dom.viewSwitcher) dom.viewSwitcher.hidden = true;
    if (dom.favoritesSection) dom.favoritesSection.hidden = false;
    if (dom.allZonesSection) dom.allZonesSection.hidden = false;
    if (dom.resetFavoritesBtn) dom.resetFavoritesBtn.hidden = true;
    if (dom.favoritesGlobalCta) dom.favoritesGlobalCta.hidden = true;
    if (dom.backToFavoritesBtn) dom.backToFavoritesBtn.hidden = true;
    return;
  }

  const isFavView = appState.activeView === 'favorites';

  if (dom.viewSwitcher) dom.viewSwitcher.hidden = false;
  if (dom.tabFavoritesBtn) {
    dom.tabFavoritesBtn.classList.toggle('is-active', isFavView);
    dom.tabFavoritesBtn.setAttribute('aria-pressed', isFavView ? 'true' : 'false');
  }
  if (dom.tabAllBtn) {
    dom.tabAllBtn.classList.toggle('is-active', !isFavView);
    dom.tabAllBtn.setAttribute('aria-pressed', !isFavView ? 'true' : 'false');
  }

  if (dom.favoritesSection) dom.favoritesSection.hidden = !isFavView;
  if (dom.allZonesSection) dom.allZonesSection.hidden = isFavView;
  if (dom.resetFavoritesBtn) dom.resetFavoritesBtn.hidden = !isFavView;
  if (dom.favoritesGlobalCta) dom.favoritesGlobalCta.hidden = !isFavView;
  if (dom.backToFavoritesBtn) dom.backToFavoritesBtn.hidden = isFavView;
}

/* ============================================================================
 * CONTROLLI NOTIFICHE PUSH & INVIO NOTIFICHE (IN IMPOSTAZIONI)
 * ========================================================================== */

async function handlePushToggle() {
  dom.pushToggleBtn.disabled = true;
  const result = await togglePushNotifications(getFavoriteTagKeys());
  dom.pushToggleBtn.disabled = false;

  const state = getPushState();
  renderPushControls(state);
  if (result && result.message) {
    showToast(result.message);
  }
  if (state.subscribed) {
    checkAndSendDeliveryDayNotifications();
  }
}

function loadDeliveryDayAlertEnabled() {
  try {
    return localStorage.getItem(CONFIG.STORAGE_KEYS.DELIVERY_DAY_ALERT) === '1';
  } catch {
    return false;
  }
}

function saveDeliveryDayAlertEnabled(enabled) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.DELIVERY_DAY_ALERT, enabled ? '1' : '0');
  } catch {
    // Ignora errori localStorage
  }
}

function getTodayDateKey(dateObj = getTodayStart()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadDeliveryDaySentLog(todayKey) {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.DELIVERY_DAY_SENT_LOG);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const pruned = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (k.startsWith(`${todayKey}|`) && v) {
        pruned[k] = true;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

function saveDeliveryDaySentLog(logObj) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.DELIVERY_DAY_SENT_LOG, JSON.stringify(logObj));
  } catch {
    // Ignora errori localStorage
  }
}

async function handleDeliveryDayAlertToggle() {
  if (!dom.pushDeliveryDayCheckbox) return;
  const wantsEnabled = dom.pushDeliveryDayCheckbox.checked;

  if (!wantsEnabled) {
    appState.deliveryDayAlertEnabled = false;
    saveDeliveryDayAlertEnabled(false);
    renderPushControls(getPushState());
    showToast(t('toastDeliveryDayDisabled'));
    return;
  }

  let state = getPushState();
  if (!state.subscribed) {
    dom.pushDeliveryDayCheckbox.disabled = true;
    const result = await togglePushNotifications(getFavoriteTagKeys());
    dom.pushDeliveryDayCheckbox.disabled = false;
    state = getPushState();

    if (!state.subscribed) {
      appState.deliveryDayAlertEnabled = false;
      saveDeliveryDayAlertEnabled(false);
      dom.pushDeliveryDayCheckbox.checked = false;
      renderPushControls(state);
      if (result && result.message) {
        showToast(result.message);
      }
      return;
    }
  }

  appState.deliveryDayAlertEnabled = true;
  saveDeliveryDayAlertEnabled(true);
  renderPushControls(state);

  if (appState.favorites.length === 0) {
    showToast(t('toastDeliveryDayNeedFav'));
    return;
  }

  showToast(t('toastDeliveryDayEnabled'));
  await checkAndSendDeliveryDayNotifications();
}

async function checkAndSendDeliveryDayNotifications() {
  if (!appState.deliveryDayAlertEnabled) return;
  const pushState = getPushState();
  if (!pushState.subscribed) return;
  if (appState.favorites.length === 0 || !appState.schedule?.zones?.length) return;

  const todayStart = getTodayStart();
  const todayKey = getTodayDateKey(todayStart);
  const sentLog = loadDeliveryDaySentLog(todayKey);
  const zoneMap = new Map(appState.schedule.zones.map((z) => [z.id, z]));
  let updatedLog = false;

  for (const favId of appState.favorites) {
    const zone = zoneMap.get(favId);
    if (!zone || !Array.isArray(zone.shifts)) continue;

    for (const shift of zone.shifts) {
      const parsed = parseItalianDateLabel(shift.date);
      if (!parsed || parsed.getTime() !== todayStart.getTime()) continue;

      const shiftSig = shift.rawValue || shift.timeFormatted || shift.type;
      const dedupeKey = `${todayKey}|${zone.id}|${shiftSig}`;
      if (sentLog[dedupeKey]) continue;

      const localizedDate = localizeDateLabel(shift.date);
      const body =
        shift.type === 'notice'
          ? t('pushDeliveryDayBodyNotice', { date: localizedDate, notice: shift.rawValue })
          : t('pushDeliveryDayBodyTime', {
              date: localizedDate,
              time: shift.timeFormatted || shift.rawValue
            });

      const res = await sendDeviceNotification({
        title: t('pushDeliveryDayTitle', { zone: zone.name }),
        body,
        tag: `turni-idrici-delivery-${todayKey}-${zone.id}`
      });

      if (res.ok) {
        sentLog[dedupeKey] = true;
        updatedLog = true;
      }
    }
  }

  if (updatedLog) {
    saveDeliveryDaySentLog(sentLog);
  }
}

function describeNextShiftForNotification(zone, dates) {
  const nextInfo = resolveNextShift(zone.shifts, dates);
  if (nextInfo.kind === 'time') {
    const dayLabel = nextInfo.relativeTag || localizeDateLabel(nextInfo.shift.date);
    return `${dayLabel} • ${nextInfo.shift.timeFormatted}`;
  }
  if (nextInfo.kind === 'notice') {
    return `${localizeDateLabel(nextInfo.shift.date)} — ${nextInfo.shift.rawValue}`;
  }
  return t('noShiftWeek');
}

async function handlePushTestSend() {
  if (!dom.pushTestBtn) return;
  dom.pushTestBtn.disabled = true;
  dom.pushTestBtn.textContent = t('pushBtnSendingTest');

  let body = t('pushTestBodyNoFav');
  if (appState.favorites.length > 0 && appState.schedule?.zones?.length > 0) {
    const zoneMap = new Map(appState.schedule.zones.map((z) => [z.id, z]));
    const firstFav = appState.favorites.map((id) => zoneMap.get(id)).find(Boolean);
    if (firstFav) {
      const detail = describeNextShiftForNotification(firstFav, appState.schedule.dates || []);
      body = t('pushTestBodyWithFav', { zone: firstFav.name, detail });
    }
  }

  const result = await sendDeviceNotification({
    title: t('pushTestTitle'),
    body,
    tag: 'turni-idrici-test'
  });

  dom.pushTestBtn.disabled = false;
  dom.pushTestBtn.textContent = t('pushBtnTest');

  if (result.ok) {
    showToast(t('toastPushTestSent'));
  } else if (result.message) {
    showToast(result.message);
  }
}

async function notifyFavoriteScheduleChanges(previousData, nextData) {
  const pushState = getPushState();
  if (!pushState.subscribed || appState.favorites.length === 0) {
    return;
  }

  const prevZones = new Map((previousData?.zones || []).map((z) => [z.id, z]));
  const nextZones = new Map((nextData?.zones || []).map((z) => [z.id, z]));
  const dates = nextData?.dates || [];

  for (const favId of appState.favorites) {
    const prevZone = prevZones.get(favId);
    const nextZone = nextZones.get(favId);
    if (!prevZone || !nextZone) continue;

    const prevSig = JSON.stringify(prevZone.shifts || []);
    const nextSig = JSON.stringify(nextZone.shifts || []);
    if (prevSig !== nextSig) {
      const detail = describeNextShiftForNotification(nextZone, dates);
      await sendDeviceNotification({
        title: t('pushChangeTitle', { zone: nextZone.name }),
        body: t('pushChangeBody', { detail }),
        tag: `turni-idrici-change-${nextZone.id}`
      });
    }
  }
}

function renderPushControls(state) {
  if (!state || !dom.pushCard) return;

  dom.pushCard.dataset.status = state.status;
  dom.pushDeniedGuide.hidden = state.status !== 'denied';

  if (dom.pushTestBtn) {
    const canTest = state.status === 'active';
    dom.pushTestBtn.hidden = !canTest;
    dom.pushTestBtn.disabled = !canTest;
    dom.pushTestBtn.textContent = t('pushBtnTest');
  }

  if (dom.pushDeliveryDayCheckbox) {
    const isUnsupported = state.status === 'unsupported' || state.status === 'loading';
    dom.pushDeliveryDayCheckbox.checked = appState.deliveryDayAlertEnabled && state.subscribed;
    dom.pushDeliveryDayCheckbox.disabled = isUnsupported;
  }

  if (dom.pushDeliveryDayLabel) {
    dom.pushDeliveryDayLabel.textContent = t('pushDeliveryDayLabel');
  }

  if (dom.pushDeliveryDayDesc) {
    dom.pushDeliveryDayDesc.textContent =
      appState.favorites.length > 0 ? t('pushDeliveryDayDesc') : t('pushDeliveryDayDescNoFav');
  }

  switch (state.status) {
    case 'active': {
      const count = appState.favorites.length;
      dom.pushStatusBadge.textContent = t('pushStatusActive');
      dom.pushStatusBadge.className = 'status-pill status-pill--active';
      dom.pushDescription.textContent =
        count > 0
          ? t('pushDescActiveWithFavs', {
              count,
              word: count === 1 ? t('pushZoneWordOne') : t('pushZoneWordMany')
            })
          : t('pushDescActiveNoFavs');
      dom.pushToggleBtn.hidden = false;
      dom.pushToggleBtn.textContent = t('pushBtnDisable');
      dom.pushToggleBtn.className = 'btn btn--ghost btn--sm';
      dom.pushToggleBtn.disabled = false;
      break;
    }

    case 'inactive':
      dom.pushStatusBadge.textContent = t('pushStatusInactive');
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent = t('pushDescInactive');
      dom.pushToggleBtn.hidden = false;
      dom.pushToggleBtn.textContent = t('pushBtnEnable');
      dom.pushToggleBtn.className = 'btn btn--primary btn--sm';
      dom.pushToggleBtn.disabled = false;
      break;

    case 'denied':
      dom.pushStatusBadge.textContent = t('pushStatusDenied');
      dom.pushStatusBadge.className = 'status-pill status-pill--warn';
      dom.pushDescription.textContent = t('pushDescDenied');
      dom.pushToggleBtn.hidden = false;
      dom.pushToggleBtn.textContent = t('pushBtnDeniedHelp');
      dom.pushToggleBtn.className = 'btn btn--ghost btn--sm';
      dom.pushToggleBtn.disabled = false;
      break;

    case 'ios_install_required':
      dom.pushStatusBadge.textContent = t('pushStatusIos');
      dom.pushStatusBadge.className = 'status-pill status-pill--info';
      dom.pushDescription.textContent = t('pushDescIos');
      dom.pushToggleBtn.hidden = false;
      dom.pushToggleBtn.textContent = t('pushBtnIosHelp');
      dom.pushToggleBtn.className = 'btn btn--ghost btn--sm';
      dom.pushToggleBtn.disabled = false;
      dom.iosBanner.hidden = false;
      break;

    case 'unsupported':
      dom.pushStatusBadge.textContent = t('pushStatusUnsupported');
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent = t('pushDescUnsupported');
      dom.pushToggleBtn.hidden = true;
      break;

    default:
      dom.pushStatusBadge.textContent = t('pushStatusChecking');
      dom.pushStatusBadge.className = 'status-pill status-pill--neutral';
      dom.pushDescription.textContent = t('pushDescChecking');
      dom.pushToggleBtn.hidden = true;
      break;
  }
}

/* ============================================================================
 * GEOLOCALIZZAZIONE OPZIONALE (IN IMPOSTAZIONI, DISATTIVATA DI DEFAULT)
 * ========================================================================== */

function initGeolocationUI() {
  appState.geo.supported = isGeolocationSupported();
  appState.geo.enabled = appState.geo.supported && loadGeolocationEnabled();
  appState.geo.isLocating = false;
  appState.geo.lastResult = null;
  renderGeolocationUI();
}

async function handleGeoToggle() {
  if (!appState.geo.supported) {
    showToast(t('toastGeoUnsupported'));
    return;
  }

  if (appState.geo.enabled) {
    appState.geo.enabled = false;
    appState.geo.isLocating = false;
    appState.geo.lastResult = null;
    saveGeolocationEnabled(false);
    renderGeolocationUI();
    showToast(t('toastGeoDisabled'));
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

function getLocalizedGeoError(result) {
  if (!result) return t('geoErrUnknown');
  switch (result.errorCode) {
    case 'denied':
      return t('geoErrDenied');
    case 'unavailable':
      return t('geoErrUnavailable');
    case 'timeout':
      return t('geoErrTimeout');
    case 'unsupported':
      return t('geoDescUnsupported');
    default:
      return result.message || t('geoErrUnknown');
  }
}

function renderGeolocationUI() {
  if (!dom.geoCard) return;

  const { supported, enabled, isLocating, lastResult } = appState.geo;

  if (!supported) {
    dom.geoStatusBadge.textContent = t('geoStatusUnsupported');
    dom.geoStatusBadge.className = 'status-pill status-pill--neutral';
    dom.geoDescription.textContent = t('geoDescUnsupported');
    dom.geoToggleBtn.textContent = t('geoBtnUnavailable');
    dom.geoToggleBtn.disabled = true;
    dom.geoToggleBtn.setAttribute('aria-pressed', 'false');
    dom.geoDetectBtn.hidden = true;
    dom.geoResult.hidden = true;
    return;
  }

  dom.geoToggleBtn.disabled = isLocating;
  dom.geoToggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');

  if (isLocating) {
    dom.geoStatusBadge.textContent = t('geoStatusLocating');
    dom.geoStatusBadge.className = 'status-pill status-pill--info';
    dom.geoToggleBtn.textContent = t('geoBtnDisable');
    dom.geoDetectBtn.hidden = false;
    dom.geoDetectBtn.disabled = true;
    dom.geoDetectBtn.textContent = t('geoBtnWait');
    dom.geoResult.className = 'geo-result geo-result--info';
    dom.geoResult.innerHTML = `<p class="geo-result__text">${escapeHtml(t('geoLocatingText'))}</p>`;
    dom.geoResult.hidden = false;
    return;
  }

  if (!enabled) {
    const wasDenied = lastResult && !lastResult.ok && lastResult.errorCode === 'denied';
    dom.geoStatusBadge.textContent = wasDenied ? t('geoStatusDenied') : t('geoStatusOff');
    dom.geoStatusBadge.className = wasDenied
      ? 'status-pill status-pill--warn'
      : 'status-pill status-pill--neutral';
    dom.geoDescription.textContent = t('geoDescOff');
    dom.geoToggleBtn.textContent = t('geoBtnEnable');
    dom.geoToggleBtn.className = 'btn btn--ghost btn--sm';
    dom.geoDetectBtn.hidden = true;

    if (wasDenied) {
      dom.geoResult.className = 'geo-result geo-result--warn';
      dom.geoResult.innerHTML = `<p class="geo-result__text">${escapeHtml(getLocalizedGeoError(lastResult))}</p>`;
      dom.geoResult.hidden = false;
    } else {
      dom.geoResult.hidden = true;
      dom.geoResult.innerHTML = '';
    }
    return;
  }

  dom.geoToggleBtn.textContent = t('geoBtnDisable');
  dom.geoToggleBtn.className = 'btn btn--ghost btn--sm';
  dom.geoDetectBtn.hidden = false;
  dom.geoDetectBtn.disabled = false;
  dom.geoDetectBtn.textContent = lastResult ? t('geoBtnRefresh') : t('geoBtnDetect');
  dom.geoDescription.textContent = t('geoDescOn');

  if (!lastResult) {
    dom.geoStatusBadge.textContent = t('geoStatusReady');
    dom.geoStatusBadge.className = 'status-pill status-pill--active';
    dom.geoResult.hidden = true;
    dom.geoResult.innerHTML = '';
    return;
  }

  if (!lastResult.ok) {
    dom.geoStatusBadge.textContent = t('geoStatusError');
    dom.geoStatusBadge.className = 'status-pill status-pill--warn';
    dom.geoResult.className = 'geo-result geo-result--warn';
    dom.geoResult.innerHTML = `<p class="geo-result__text">${escapeHtml(getLocalizedGeoError(lastResult))}</p>`;
    dom.geoResult.hidden = false;
    return;
  }

  if (lastResult.outOfArea) {
    const km =
      getLang() === 'it'
        ? lastResult.distanceKm.toFixed(1).replace('.', ',')
        : lastResult.distanceKm.toFixed(1);
    const detail = lastResult.municipality
      ? t('geoOutOfAreaDetailMunicipality', { place: lastResult.municipality, km })
      : t('geoOutOfAreaDetailDistance', { km });

    dom.geoStatusBadge.textContent = t('geoStatusOutOfArea');
    dom.geoStatusBadge.className = 'status-pill status-pill--warn';
    dom.geoResult.className = 'geo-result geo-result--warn';
    dom.geoResult.innerHTML = `
      <p class="geo-result__title">${escapeHtml(t('geoOutOfAreaTitle'))}</p>
      <p class="geo-result__text">${escapeHtml(t('geoOutOfAreaBody', { detail }))}</p>
    `;
    dom.geoResult.hidden = false;
    return;
  }

  dom.geoStatusBadge.textContent = t('geoStatusInArea');
  dom.geoStatusBadge.className = 'status-pill status-pill--active';
  const accuracy = lastResult.coords?.accuracy ? ` (±${lastResult.coords.accuracy} m)` : '';

  if (lastResult.street && appState.searchIndex.length > 0) {
    const searchOutcome = searchZones(appState.searchIndex, lastResult.street);
    const bestMatch = searchOutcome.results[0] || null;

    if (bestMatch) {
      const zone = bestMatch.zone;
      const isFav = appState.favorites.includes(zone.id);
      const matchedStreetLabel = bestMatch.matchedStreets[0]?.label || lastResult.street;

      dom.geoResult.className = 'geo-result geo-result--match';
      dom.geoResult.innerHTML = `
        <p class="geo-result__title">${escapeHtml(t('geoDetectedTitle', { street: lastResult.street, accuracy }))}</p>
        <p class="geo-result__text">${escapeHtml(t('geoMatchedBody', { zone: zone.name, matchedStreet: matchedStreetLabel }))}</p>
        <div class="geo-result__actions">
          <button
            type="button"
            class="btn btn--secondary btn--sm"
            data-action="geo-apply-search"
            data-geo-query="${escapeHtml(matchedStreetLabel)}"
            data-zone-id="${escapeHtml(zone.id)}"
          >
            ${escapeHtml(t('geoShowZoneBtn', { zone: zone.name }))}
          </button>
          <button
            type="button"
            class="fav-btn${isFav ? ' is-active' : ''}"
            data-action="toggle-favorite"
            data-zone-id="${escapeHtml(zone.id)}"
            aria-pressed="${isFav ? 'true' : 'false'}"
          >
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
            <span>${escapeHtml(isFav ? t('followed') : `${t('follow')} ${zone.name}`)}</span>
          </button>
        </div>
      `;
      dom.geoResult.hidden = false;
      return;
    }

    dom.geoResult.className = 'geo-result geo-result--info';
    dom.geoResult.innerHTML = `
      <p class="geo-result__title">${escapeHtml(t('geoDetectedTitle', { street: lastResult.street, accuracy }))}</p>
      <p class="geo-result__text">${escapeHtml(t('geoNoDirectMatchBody'))}</p>
      <div class="geo-result__actions">
        <button
          type="button"
          class="btn btn--secondary btn--sm"
          data-action="geo-apply-search"
          data-geo-query="${escapeHtml(lastResult.street)}"
        >
          ${escapeHtml(t('geoSearchStreetBtn', { street: lastResult.street }))}
        </button>
      </div>
    `;
    dom.geoResult.hidden = false;
    return;
  }

  dom.geoResult.className = 'geo-result geo-result--info';
  dom.geoResult.innerHTML = `
    <p class="geo-result__title">${escapeHtml(t('geoInAreaNoStreetTitle', { accuracy }))}</p>
    <p class="geo-result__text">${escapeHtml(t('geoInAreaNoStreetBody'))}</p>
  `;
  dom.geoResult.hidden = false;
}

/* ============================================================================
 * RENDERING SEZIONI PRINCIPALI, BANNER & RECUPERO FOGLIO GOOGLE
 * ========================================================================== */

function renderAll() {
  appState.searchIndex = buildSearchIndex(appState.schedule?.zones || []);
  renderLastUpdate();
  renderFavorites();
  renderAllZones();
  renderViewMode();
  renderGeolocationUI();
  renderPushControls(getPushState());
}

function renderCurrentBannerState() {
  if (appState.sourceMode === 'demo') {
    renderStatusBanner('demo');
  } else if (appState.sourceMode === 'offline-cache') {
    renderStatusBanner('offline', appState.cachedAt || appState.schedule?.updatedAt);
  } else if (appState.sourceMode === 'error') {
    renderStatusBanner('error');
  } else if (appState.sourceMode === 'live') {
    renderStatusBanner(navigator.onLine ? 'none' : 'offline', appState.cachedAt);
  }
}

function renderStatusBanner(mode, timestamp) {
  if (mode === 'none') {
    dom.statusBanner.hidden = true;
    dom.statusBannerHelpBtn.hidden = true;
    return;
  }

  dom.statusBanner.hidden = false;
  dom.statusBanner.className = `status-banner status-banner--${mode}`;

  if (mode === 'demo') {
    dom.statusBannerText.textContent = t('demoBanner');
    dom.statusBannerHelpBtn.hidden = true;
  } else if (mode === 'offline') {
    const formatted = formatTimestamp(timestamp);
    dom.statusBannerText.textContent = formatted
      ? t('offlineBannerWithTime', { time: formatted })
      : t('offlineBannerGeneric');
    dom.statusBannerHelpBtn.hidden = false;
    dom.statusBannerHelpBtn.textContent = t('sheetHelpBtn');
  } else if (mode === 'error') {
    dom.statusBannerText.textContent = t('errorBanner');
    dom.statusBannerHelpBtn.hidden = false;
    dom.statusBannerHelpBtn.textContent = t('sheetHelpBtn');
  }
}

function buildRecoveryHtml() {
  const officialBtnHtml = isOfficialSheetConfigured()
    ? `<a href="${escapeHtml(CONFIG.OFFICIAL_SHEET_URL)}" target="_blank" rel="noopener noreferrer" class="btn btn--secondary btn--sm">${escapeHtml(t('sheetOpenOfficialBtn'))}</a>`
    : '';

  const errorDetailHtml = appState.lastError
    ? `<p class="recovery-card__detail"><strong>${escapeHtml(t('sheetRecoveryDetailLabel'))}</strong> ${escapeHtml(appState.lastError)}</p>`
    : '';

  return `
    <h3 class="recovery-card__title">${escapeHtml(t('sheetRecoveryTitle'))}</h3>
    <p class="recovery-card__intro">${escapeHtml(t('sheetRecoveryIntro'))}</p>
    <ol class="recovery-card__steps">
      <li>${escapeHtml(t('sheetRecoveryStep1'))}</li>
      <li>${escapeHtml(t('sheetRecoveryStep2'))}</li>
      <li>${escapeHtml(t('sheetRecoveryStep3'))}</li>
    </ol>
    ${errorDetailHtml}
    <div class="recovery-card__actions">
      <button type="button" class="btn btn--primary btn--sm" data-action="retry-load">
        ${escapeHtml(t('sheetRetryBtn'))}
      </button>
      ${officialBtnHtml}
    </div>
  `;
}

function renderSheetRecoveryPanel() {
  if (!dom.sheetRecoveryPanel) return;

  const hasSheetProblem =
    appState.sourceMode === 'offline-cache' || appState.sourceMode === 'error';

  if (!hasSheetProblem || !appState.showRecoveryPanel) {
    dom.sheetRecoveryPanel.hidden = true;
    dom.sheetRecoveryPanel.innerHTML = '';
    return;
  }

  dom.sheetRecoveryPanel.innerHTML = buildRecoveryHtml();
  dom.sheetRecoveryPanel.hidden = false;
}

function renderSheetStatusCard() {
  if (!dom.sheetStatusCard) return;

  const formattedTime = formatTimestamp(appState.cachedAt || appState.schedule?.updatedAt) || '—';

  if (appState.sourceMode === 'live') {
    dom.sheetStatusBadge.textContent = t('sheetStatusLive');
    dom.sheetStatusBadge.className = 'status-pill status-pill--active';
    dom.sheetStatusDesc.textContent = t('sheetStatusDescLive', { time: formattedTime });
    dom.sheetSettingsRecovery.hidden = true;
    dom.sheetSettingsRecovery.innerHTML = '';
  } else if (appState.sourceMode === 'demo') {
    dom.sheetStatusBadge.textContent = t('sheetStatusDemo');
    dom.sheetStatusBadge.className = 'status-pill status-pill--info';
    dom.sheetStatusDesc.textContent = t('sheetStatusDescDemo');
    dom.sheetSettingsRecovery.hidden = true;
    dom.sheetSettingsRecovery.innerHTML = '';
  } else if (appState.sourceMode === 'offline-cache') {
    dom.sheetStatusBadge.textContent = t('sheetStatusOffline');
    dom.sheetStatusBadge.className = 'status-pill status-pill--warn';
    dom.sheetStatusDesc.textContent = t('sheetStatusDescOffline', { time: formattedTime });
    dom.sheetSettingsRecovery.innerHTML = buildRecoveryHtml();
    dom.sheetSettingsRecovery.hidden = false;
  } else {
    dom.sheetStatusBadge.textContent = t('sheetStatusError');
    dom.sheetStatusBadge.className = 'status-pill status-pill--warn';
    dom.sheetStatusDesc.textContent = t('sheetStatusDescError');
    dom.sheetSettingsRecovery.innerHTML = buildRecoveryHtml();
    dom.sheetSettingsRecovery.hidden = false;
  }
}

function renderLastUpdate() {
  if (!appState.schedule) {
    dom.lastUpdateLabel.textContent = t('waitingSubtitle');
    return;
  }

  const label = formatTimestamp(appState.schedule.updatedAt);
  if (appState.sourceMode === 'demo') {
    dom.lastUpdateLabel.textContent = t('demoSubtitle', {
      count: appState.schedule.zones.length
    });
  } else {
    dom.lastUpdateLabel.textContent = t('liveSubtitle', {
      time: label,
      sheet: appState.schedule.sheetName || 'SETTIMANALE'
    });
  }
}

function renderFavorites() {
  if (!appState.schedule) return;

  const zoneMap = new Map(appState.schedule.zones.map((z) => [z.id, z]));
  const favoriteZones = appState.favorites
    .map((id) => zoneMap.get(id))
    .filter(Boolean);

  dom.favoritesCount.textContent = `${favoriteZones.length}`;

  if (favoriteZones.length === 0) {
    dom.favoritesContainer.innerHTML = `
      <div class="onboarding-card">
        <h3 class="onboarding-card__title">${escapeHtml(t('onboardingTitle'))}</h3>
        <p class="onboarding-card__subtitle">${escapeHtml(t('onboardingSubtitle'))}</p>
        <div class="onboarding-card__actions">
          <button type="button" class="btn btn--primary btn--sm" data-action="focus-search">
            ${escapeHtml(t('onboardingSearchBtn'))}
          </button>
          <button type="button" class="btn btn--ghost btn--sm" data-action="open-settings">
            ${escapeHtml(t('onboardingSettingsBtn'))}
          </button>
        </div>
      </div>
    `;
    return;
  }

  const dates = appState.schedule.dates || [];
  dom.favoritesContainer.innerHTML = favoriteZones
    .map((zone) => renderFavoriteZoneCard(zone, dates))
    .join('');

  alignWeekStripsToToday(dom.favoritesContainer);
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
          <span class="next-shift__eyebrow">${escapeHtml(t('nextShiftEyebrow'))}</span>
          ${dayTag}
        </div>
        <div class="next-shift__main">
          <span class="next-shift__date">${escapeHtml(localizeDateLabel(nextShiftInfo.shift.date))}</span>
          <span class="next-shift__time">${escapeHtml(nextShiftInfo.shift.timeFormatted)}</span>
        </div>
      </div>
    `;
  } else if (nextShiftInfo.kind === 'notice') {
    highlightHtml = `
      <div class="next-shift next-shift--notice">
        <div class="next-shift__meta">
          <span class="next-shift__eyebrow">${escapeHtml(t('noticeEyebrow'))}</span>
          <span class="day-chip day-chip--warn">${escapeHtml(localizeDateLabel(nextShiftInfo.shift.date))}</span>
        </div>
        <div class="next-shift__notice-text">
          ${escapeHtml(nextShiftInfo.shift.rawValue)}
        </div>
      </div>
    `;
  } else {
    highlightHtml = `
      <div class="next-shift next-shift--empty">
        <span class="next-shift__eyebrow">${escapeHtml(t('weekStatusEyebrow'))}</span>
        <p class="next-shift__empty-text">${escapeHtml(t('noShiftWeek'))}</p>
      </div>
    `;
  }

  const shiftsWord = zone.shifts.length === 1 ? t('shiftSingular') : t('shiftPlural');

  return `
    <article class="zone-card zone-card--favorite" data-zone-id="${escapeHtml(zone.id)}">
      <div class="zone-card__top">
        <div class="zone-card__title-group">
          <span class="zone-badge zone-badge--favorite">${escapeHtml(zone.name)}</span>
          <span class="zone-tag-meta">${escapeHtml(t('shiftsInTable', { count: zone.shifts.length, word: shiftsWord }))}</span>
        </div>
        <button
          type="button"
          class="fav-btn is-active"
          data-action="toggle-favorite"
          data-zone-id="${escapeHtml(zone.id)}"
          aria-pressed="true"
          aria-label="${escapeHtml(t('unfollowZoneAria', { name: zone.name }))}"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
          <span>${escapeHtml(t('followed'))}</span>
        </button>
      </div>

      ${highlightHtml}

      ${renderWeekPills(zone, dates)}

      <details class="streets-details">
        <summary class="streets-details__summary">
          <span>${escapeHtml(t('streetsInZone'))}</span>
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </summary>
        <p class="streets-details__text">${escapeHtml(zone.streets || t('streetsUnavailable'))}</p>
      </details>
    </article>
  `;
}

function renderSearchSuggestions(searchOutcome, dates) {
  if (!dom.searchSuggestions) return;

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
    ? t('suggestionsHeaderFuzzy')
    : t('suggestionsHeaderExact');

  const itemsHtml = searchOutcome.suggestions
    .map((item) => {
      const zoneObj = zoneById.get(item.zoneId);
      const nextInfo = zoneObj ? resolveNextShift(zoneObj.shifts, dates) : { kind: 'empty' };

      let nextLabel = '';
      if (nextInfo.kind === 'time') {
        nextLabel = `${formatShortDate(nextInfo.shift.date)} • ${nextInfo.shift.timeFormatted}`;
      } else if (nextInfo.kind === 'notice') {
        nextLabel = t('noticePillValue');
      }

      let noteChip = '';
      if (item.note) {
        noteChip = `<span class="suggestion-item__note">${escapeHtml(item.note)}</span>`;
      } else if (item.kind === 'fuzzy') {
        noteChip = `<span class="suggestion-item__note">${escapeHtml(t('similarTag'))}</span>`;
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
      <span class="search-suggestions__tip">${escapeHtml(t('suggestionsTip'))}</span>
    </div>
    <div class="search-suggestions__list">${itemsHtml}</div>
  `;
  dom.searchSuggestions.hidden = false;
}

function renderAllZones() {
  if (!appState.schedule) return;

  const allZones = appState.schedule.zones || [];
  const dates = appState.schedule.dates || [];
  const query = appState.searchQuery.trim();
  const searchOutcome = searchZones(appState.searchIndex, query);
  const filtered = searchOutcome.results;

  renderSearchSuggestions(searchOutcome, dates);

  if (query) {
    if (searchOutcome.hasOnlyFuzzy) {
      dom.zonesCount.textContent =
        filtered.length === 1
          ? t('zonesCountSimilarOne')
          : t('zonesCountSimilarMany', { found: filtered.length });
    } else {
      dom.zonesCount.textContent = t('zonesCountFiltered', {
        found: filtered.length,
        total: allZones.length
      });
    }
  } else {
    dom.zonesCount.textContent = t('zonesCountAll', { total: allZones.length });
  }

  if (filtered.length === 0) {
    dom.zonesContainer.innerHTML = `
      <div class="empty-state">
        <p class="empty-state__title">${escapeHtml(t('emptySearchTitle', { query }))}</p>
        <p class="empty-state__hint">${escapeHtml(t('emptySearchHint'))}</p>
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

      let summaryBadgeHtml = `<span class="mini-status mini-status--empty">${escapeHtml(t('noShiftMini'))}</span>`;
      if (nextInfo.kind === 'time') {
        const shortDay = formatShortDate(nextInfo.shift.date);
        summaryBadgeHtml = `<span class="mini-status mini-status--time">${escapeHtml(shortDay)} • ${escapeHtml(nextInfo.shift.timeFormatted)}</span>`;
      } else if (nextInfo.kind === 'notice') {
        summaryBadgeHtml = `<span class="mini-status mini-status--warn">${escapeHtml(t('noticeMiniPrefix'))}: ${escapeHtml(truncateText(nextInfo.shift.rawValue, 30))}</span>`;
      }

      const highlightedName = highlightText(zone.name, query);
      const highlightedStreets = streetsMatch
        ? highlightMatchedStreets(zone.streets || t('streetsUnavailable'), matchedStreets, query)
        : highlightText(zone.streets || t('streetsUnavailable'), query);

      let matchBannerHtml = '';
      if (streetsMatch) {
        const primary = matchedStreets[0];
        const extraCount = matchedStreets.length - 1;
        const prefixText =
          primary.kind === 'fuzzy'
            ? t('matchSimilarLabel')
            : primary.kind === 'range'
              ? t('matchRangeLabel')
              : t('matchFoundLabel');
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
              aria-label="${escapeHtml(isFav ? t('unfollowZoneAria', { name: zone.name }) : t('followZoneAria', { name: zone.name }))}"
            >
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
              <span>${escapeHtml(isFav ? t('followed') : t('follow'))}</span>
            </button>
          </div>

          ${matchBannerHtml}

          ${renderWeekPills(zone, dates)}

          <details class="streets-details"${streetsMatch ? ' open' : ''}>
            <summary class="streets-details__summary">
              <span>${escapeHtml(t('streetsOfZone'))}</span>
              <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </summary>
            <p class="streets-details__text">${highlightedStreets}</p>
          </details>
        </article>
      `;
    })
    .join('');

  alignWeekStripsToToday(dom.zonesContainer);
}

/* ============================================================================
 * BARRA GIORNI SCORREVOLE (GIORNO CORRENTE NELLA 3ª COLONNA)
 * ========================================================================== */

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
      const localizedDate = localizeDateLabel(dateLabel);

      let stateClass = 'week-pill--empty';
      let valueHtml = '<span class="week-pill__value">—</span>';
      let titleAttr = t('dayTooltipNone', { date: localizedDate });

      if (shift && shift.type === 'time') {
        stateClass = 'week-pill--time';
        valueHtml = `<span class="week-pill__value">${escapeHtml(shift.timeFormatted)}</span>`;
        titleAttr = t('dayTooltipTime', { date: localizedDate, time: shift.timeFormatted });
      } else if (shift && shift.type === 'notice') {
        stateClass = 'week-pill--notice';
        valueHtml = `<span class="week-pill__value">${escapeHtml(t('noticePillValue'))}</span>`;
        titleAttr = t('dayTooltipNotice', { date: localizedDate, text: shift.rawValue });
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
        <div class="${classes}" role="listitem" title="${escapeHtml(titleAttr)}">
          <span class="week-pill__day">${escapeHtml(weekdayShort)}</span>
          <span class="week-pill__num">${escapeHtml(dayNum)}</span>
          ${valueHtml}
        </div>
      `;
    })
    .join('');

  return `
    <div class="week-strip-wrap">
      <button
        type="button"
        class="week-scroll-btn week-scroll-btn--prev"
        data-action="scroll-week"
        data-dir="-1"
        aria-label="${escapeHtml(t('scrollDaysLeftAria'))}"
        title="${escapeHtml(t('scrollDaysLeftAria'))}"
      >
        ‹
      </button>
      <div class="week-grid" role="list" aria-label="${escapeHtml(t('weekGridAria', { name: zone.name }))}">
        ${pillsHtml}
      </div>
      <button
        type="button"
        class="week-scroll-btn week-scroll-btn--next"
        data-action="scroll-week"
        data-dir="1"
        aria-label="${escapeHtml(t('scrollDaysRightAria'))}"
        title="${escapeHtml(t('scrollDaysRightAria'))}"
      >
        ›
      </button>
    </div>
  `;
}

function measurePillStep(strip) {
  const pills = strip.querySelectorAll('.week-pill');
  if (pills.length >= 2) {
    const delta = pills[1].offsetLeft - pills[0].offsetLeft;
    if (delta > 0) return delta;
  }
  return pills[0] ? pills[0].offsetWidth + 7 : 80;
}

/**
 * Allinea ogni barra giornaliera in modo che il giorno corrente (.is-today)
 * compaia nella 3ª colonna verticale visibile (2 giorni passati a sinistra, futuri a destra).
 */
function alignWeekStripsToToday(container) {
  if (!container) return;

  requestAnimationFrame(() => {
    const strips = container.querySelectorAll('.week-grid');
    strips.forEach((strip) => {
      const todayPill = strip.querySelector('.week-pill.is-today');
      if (!todayPill) return;
      const step = measurePillStep(strip);
      const targetLeft = Math.max(0, todayPill.offsetLeft - step * 2);
      strip.scrollLeft = targetLeft;
    });
  });
}

function renderLoadingSkeleton() {
  const skeleton = `
    <div class="skeleton-card" aria-hidden="true"></div>
    <div class="skeleton-card" aria-hidden="true"></div>
  `;
  dom.favoritesContainer.innerHTML = skeleton;
  dom.zonesContainer.innerHTML = skeleton;
}

function renderErrorState() {
  dom.favoritesContainer.innerHTML = '';
  dom.zonesContainer.innerHTML = '';
}

/* ============================================================================
 * PARSING DATE ITALIANE & CALCOLO PROSSIMO TURNO
 * ========================================================================== */

function getTodayStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseItalianDateLabel(label) {
  if (!label) return null;

  const normalized = label.toLowerCase().trim();
  const match = normalized.match(/(\d{1,2})\s+([a-zà-ù]+)/i);
  if (!match) return null;

  const day = parseInt(match[1], 10);
  const monthName = match[2];
  const month = ITALIAN_MONTH_MAP[monthName];
  if (month === undefined || Number.isNaN(day)) return null;

  const now = new Date();
  let year = now.getFullYear();

  if (now.getMonth() === 11 && month === 0) {
    year += 1;
  } else if (now.getMonth() === 0 && month === 11) {
    year -= 1;
  }

  return new Date(year, month, day);
}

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
      relativeTag = t('todayTag');
    } else if (chosenDate.getTime() === tomorrowStart.getTime()) {
      relativeTag = t('tomorrowTag');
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
  const weekdayShort = localizeWeekdayShort(parts[0] || '');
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

function highlightText(sourceText, query) {
  const raw = String(sourceText || '');
  const trimmed = String(query || '').trim();
  if (!trimmed) return escapeHtml(raw);

  const terms = Array.from(
    new Set(trimmed.split(/\s+/).filter((term) => term.length >= 2 || /^\d+$/.test(term)))
  );
  if (terms.length === 0) return escapeHtml(raw);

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

function truncateText(text, maxLen) {
  const str = String(text || '');
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
}

function formatTimestamp(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const locale = getLang() === 'en' ? 'en-GB' : 'it-IT';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function showToast(message) {
  if (!dom.toast) return;
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, 3200);
}
