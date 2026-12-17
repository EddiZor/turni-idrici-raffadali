/**
 * Turni Idrici Raffadali — Service Worker Unificato (OneSignal v16 + PWA Offline)
 *
 * Unisce in un unico Service Worker sullo scope "./":
 * 1. OneSignal Web Push SDK v16 (gestione ricezione e click notifiche push).
 * 2. Strategia PWA offline definita in ./sw.js (precache asset + fallback cache HTML).
 */

importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
importScripts('./sw.js');
