/**
 * Turni Idrici Raffadali — Configurazione Frontend PWA
 *
 * Compila i 3 parametri principali qui sotto per collegare l'app in produzione:
 * 1. APPS_SCRIPT_URL   -> URL pubblico della Web App Google Apps Script (/exec)
 * 2. ONESIGNAL_APP_ID  -> App ID del progetto Web Push OneSignal
 * 3. OFFICIAL_SHEET_URL -> Link (opzionale) al foglio Google ufficiale in sola lettura
 *
 * Finché APPS_SCRIPT_URL contiene il placeholder e DEMO_MODE_IF_UNCONFIGURED è true,
 * l'app carica automaticamente i dati dimostrativi da ./mock-data.js.
 */

export const CONFIG = {
  // Versione corrente dell'applicazione (aggiornare insieme a version.json per notificare gli utenti)
  APP_VERSION: 'V1.0.0 beta',
  APP_BUILD: 21,

  // 1) Foglio Google ufficiale del Comune di Raffadali (lettura diretta in sola lettura)
  SHEET_ID: '1EhVEtCPX6jFugsME1Qjmb-HEdUmLeb3Y2y428Q7hy1Y',
  SHEET_GID: '1917733131',

  // 2) URL Web App Google Apps Script opzionale (se configurato, usato come fonte primaria con fallback diretto al foglio)
  APPS_SCRIPT_URL: 'INSERISCI_QUI_URL_WEB_APP_APPS_SCRIPT',

  // 3) OneSignal App ID (es. xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
  ONESIGNAL_APP_ID: 'INSERISCI_QUI_ONESIGNAL_APP_ID',

  // 4) Link al foglio Google ufficiale (mostrato nel footer e nella guida recupero errori)
  OFFICIAL_SHEET_URL: 'https://docs.google.com/spreadsheets/d/1EhVEtCPX6jFugsME1Qjmb-HEdUmLeb3Y2y428Q7hy1Y/edit?gid=1917733131#gid=1917733131',

  // Se true, usa js/mock-data.js solo se né SHEET_ID né APPS_SCRIPT_URL sono configurati
  DEMO_MODE_IF_UNCONFIGURED: true,

  // Timeout richieste di rete (millisecondi)
  FETCH_TIMEOUT_MS: 12000,

  // Area geografica di riferimento del Comune di Raffadali (usata solo se l'utente attiva il GPS)
  RAFFADALI_GEO: {
    LAT: 37.4044,
    LON: 13.5326,
    MAX_RADIUS_KM: 7
  },

  // Chiavi localStorage
  STORAGE_KEYS: {
    FAVORITES: 'tir_favorite_zones_v1',
    CACHE: 'tir_cached_schedule_v1',
    THEME: 'tir_theme_v1',
    LANG: 'tir_lang_v1',
    IOS_BANNER_DISMISSED: 'tir_ios_banner_dismissed_v1',
    SYNCED_TAGS: 'tir_onesignal_synced_tags_v1',
    LOCAL_PUSH_ENABLED: 'tir_local_push_enabled_v1',
    DELIVERY_DAY_ALERT: 'tir_delivery_day_alert_v1',
    DELIVERY_DAY_SENT_LOG: 'tir_delivery_day_sent_v1',
    UNREAD_BADGE_COUNT: 'tir_unread_badge_count_v1',
    GEO_ENABLED: 'tir_geo_enabled_v1',
    SINGLE_INSTANCE: 'tir_active_instance_v1'
  }
};

/**
 * Verifica se un parametro è vuoto o contiene ancora un placeholder.
 *
 * @param {string} value
 * @returns {boolean}
 */
export function isPlaceholder(value) {
  if (!value || typeof value !== 'string') {
    return true;
  }
  const trimmed = value.trim();
  return trimmed === '' || trimmed.includes('INSERISCI_QUI');
}

export function isDirectSheetConfigured() {
  return !isPlaceholder(CONFIG.SHEET_ID) && !isPlaceholder(CONFIG.SHEET_GID);
}

export function isAppsScriptConfigured() {
  return !isPlaceholder(CONFIG.APPS_SCRIPT_URL);
}

export function isOneSignalConfigured() {
  return !isPlaceholder(CONFIG.ONESIGNAL_APP_ID);
}

export function isOfficialSheetConfigured() {
  return !isPlaceholder(CONFIG.OFFICIAL_SHEET_URL);
}
