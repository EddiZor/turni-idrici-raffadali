/**
 * Turni Idrici Raffadali — Geolocalizzazione Opzionale (Disattivata di Default)
 *
 * Progettata per rispettare la privacy e prevenire posizionamenti errati fuori area:
 * - Disattivata di default: non invoca mai navigator.geolocation automaticamente.
 * - Si attiva solo quando l'utente abilita esplicitamente l'opzione dal dispositivo.
 * - Verifica che le coordinate rientrino nel territorio del Comune di Raffadali
 *   (raggio ~7 km dal centro + controllo comune dal reverse geocoding).
 * - Se l'utente è fuori area, segnala l'avviso senza alterare ricerca o preferiti.
 */

import { CONFIG } from './config.js?v=13';

const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const GEO_POSITION_TIMEOUT_MS = 12000;
const REVERSE_TIMEOUT_MS = 8000;

/**
 * Verifica se il browser supporta la Geolocation API in contesto sicuro.
 */
export function isGeolocationSupported() {
  return (
    typeof navigator !== 'undefined' &&
    'geolocation' in navigator &&
    typeof navigator.geolocation.getCurrentPosition === 'function'
  );
}

/**
 * Legge la preferenza utente salvata (sempre false di default).
 */
export function loadGeolocationEnabled() {
  try {
    return localStorage.getItem(CONFIG.STORAGE_KEYS.GEO_ENABLED) === '1';
  } catch {
    return false;
  }
}

/**
 * Salva la preferenza utente per la geolocalizzazione.
 */
export function saveGeolocationEnabled(enabled) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEYS.GEO_ENABLED, enabled ? '1' : '0');
  } catch {
    // Ignora errori localStorage
  }
}

/**
 * Calcola la distanza in chilometri tra due coordinate (formula di Haversine).
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Verifica se le coordinate rientrano nel raggio configurato intorno a Raffadali.
 */
export function isWithinRaffadaliArea(lat, lon) {
  const distanceKm = calculateDistanceKm(
    lat,
    lon,
    CONFIG.RAFFADALI_GEO.LAT,
    CONFIG.RAFFADALI_GEO.LON
  );
  return {
    withinArea: distanceKm <= CONFIG.RAFFADALI_GEO.MAX_RADIUS_KM,
    distanceKm
  };
}

/**
 * Estrae via, località e comune dal payload JSON di OpenStreetMap Nominatim.
 */
export function extractStreetFromReverseGeocode(payload) {
  const addr = payload && payload.address ? payload.address : {};
  const street =
    addr.road ||
    addr.pedestrian ||
    addr.footway ||
    addr.residential ||
    addr.square ||
    addr.path ||
    addr.hamlet ||
    addr.neighbourhood ||
    addr.quarter ||
    addr.suburb ||
    '';

  const municipality =
    addr.town ||
    addr.city ||
    addr.village ||
    addr.municipality ||
    '';

  const normalizedMunicipality = municipality
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const isRaffadaliMunicipality =
    !normalizedMunicipality || normalizedMunicipality.includes('raffadali');

  const displayAddress = [street, municipality].filter(Boolean).join(', ');

  return {
    street: street.trim() || null,
    municipality: municipality.trim() || null,
    isRaffadaliMunicipality,
    displayAddress: displayAddress || payload?.display_name || null
  };
}

function getCurrentPositionAsync() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: GEO_POSITION_TIMEOUT_MS,
      maximumAge: 30000
    });
  });
}

async function reverseGeocode(lat, lon) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REVERSE_TIMEOUT_MS);

  try {
    const url = `${NOMINATIM_REVERSE_URL}?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&accept-language=it`;

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    return extractStreetFromReverseGeocode(data);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Esegue una singola rilevazione GPS su richiesta esplicita dell'utente.
 *
 * Restituisce un oggetto strutturato:
 * - { ok: false, errorCode: 'unsupported'|'denied'|'unavailable'|'timeout'|'unknown', message }
 * - { ok: true, outOfArea: true, distanceKm, municipality?, coords }
 * - { ok: true, outOfArea: false, distanceKm, coords, street, municipality, displayAddress, reverseFailed }
 */
export async function detectCurrentLocation() {
  if (!isGeolocationSupported()) {
    return {
      ok: false,
      errorCode: 'unsupported',
      message: 'Questo browser o dispositivo non supporta la geolocalizzazione.'
    };
  }

  let position;
  try {
    position = await getCurrentPositionAsync();
  } catch (err) {
    const code = err && typeof err.code === 'number' ? err.code : 0;
    if (code === 1) {
      return {
        ok: false,
        errorCode: 'denied',
        message:
          'Permesso posizione negato dal browser. Puoi riattivarlo dalle impostazioni del sito.'
      };
    }
    if (code === 2) {
      return {
        ok: false,
        errorCode: 'unavailable',
        message: 'Segnale GPS non disponibile al momento. Riprova all’aperto o usa la ricerca manuale.'
      };
    }
    if (code === 3) {
      return {
        ok: false,
        errorCode: 'timeout',
        message: 'Tempo scaduto durante il rilevamento della posizione. Riprova.'
      };
    }
    return {
      ok: false,
      errorCode: 'unknown',
      message: 'Impossibile rilevare la posizione in questo momento.'
    };
  }

  const lat = position.coords.latitude;
  const lon = position.coords.longitude;
  const accuracy = Math.round(position.coords.accuracy || 0);
  const coords = { lat, lon, accuracy };

  const areaCheck = isWithinRaffadaliArea(lat, lon);
  if (!areaCheck.withinArea) {
    return {
      ok: true,
      outOfArea: true,
      distanceKm: areaCheck.distanceKm,
      municipality: null,
      coords
    };
  }

  // Dentro il raggio di Raffadali: prova il reverse geocoding della via
  try {
    const geoInfo = await reverseGeocode(lat, lon);

    if (!geoInfo.isRaffadaliMunicipality) {
      return {
        ok: true,
        outOfArea: true,
        distanceKm: areaCheck.distanceKm,
        municipality: geoInfo.municipality,
        coords
      };
    }

    return {
      ok: true,
      outOfArea: false,
      distanceKm: areaCheck.distanceKm,
      coords,
      street: geoInfo.street,
      municipality: geoInfo.municipality || 'Raffadali',
      displayAddress: geoInfo.displayAddress,
      reverseFailed: false
    };
  } catch {
    return {
      ok: true,
      outOfArea: false,
      distanceKm: areaCheck.distanceKm,
      coords,
      street: null,
      municipality: 'Raffadali',
      displayAddress: null,
      reverseFailed: true
    };
  }
}
