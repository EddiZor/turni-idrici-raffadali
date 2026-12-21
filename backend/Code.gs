/**
 * Turni Idrici Raffadali — Backend Google Apps Script (progetto autonomo)
 *
 * Responsabilità:
 * 1. Lettura in sola lettura della scheda "SETTIMANALE" dal foglio Google ufficiale.
 * 2. Endpoint JSON pubblico tramite Web App (doGet).
 * 3. Controllo periodico via trigger temporizzato (controllaTurniErogazione) con
 *    salvataggio stato per singola zona in PropertiesService e invio notifiche push
 *    mirate tramite OneSignal REST API.
 */

const CONFIG = {
  SHEET_ID: '1EhVEtCPX6jFugsME1Qjmb-HEdUmLeb3Y2y428Q7hy1Y',
  SHEET_NAME: 'SETTIMANALE',
  SHEET_GID: 1917733131,
  ONESIGNAL_APP_ID: 'INSERISCI_QUI_ONESIGNAL_APP_ID',
  ONESIGNAL_REST_API_KEY: 'INSERISCI_QUI_ONESIGNAL_REST_API_KEY',
  PWA_URL: 'https://eddizor.github.io/turni-idrici-raffadali/',
  // Impostare su false per evitare notifiche di massa al primo avvio con memoria vuota
  NOTIFICA_AL_PRIMO_AVVIO: false,
  // Prefisso chiavi in PropertiesService (una chiave per zona per restare sotto il limite di 9 KB)
  STATE_KEY_PREFIX: 'STATE_'
};

const ONESIGNAL_API_URL = 'https://api.onesignal.com/notifications';
const TIME_REGEX = /\b(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?\b/;
const NOTICE_KEYWORDS_REGEX = /\b(rinvi\w*|sospes\w*|guast\w*|annull\w*|interrott\w*|non\s+erog\w*|chius\w*|nessun\w*)\b/i;

/**
 * Endpoint HTTP GET della Web App Google Apps Script.
 * Restituisce un payload JSON pulito con date, zone, vie e turni della settimana.
 *
 * @param {GoogleAppsScript.Events.DoGet} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doGet(e) {
  try {
    const dati = estraiDatiSettimanale();
    const payload = {
      updatedAt: new Date().toISOString(),
      sheetName: dati.sheetName,
      dates: dati.dates,
      zones: dati.zones
    };

    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    const errorPayload = {
      error: true,
      message: err && err.message ? err.message : String(err),
      updatedAt: new Date().toISOString()
    };

    return ContentService
      .createTextOutput(JSON.stringify(errorPayload))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Legge la scheda SETTIMANALE in una singola chiamata getDisplayValues()
 * e normalizza date, zone, elenco vie e turni settimanali.
 *
 * @returns {{ sheetName: string, dates: string[], zones: Array<Object> }}
 */
function estraiDatiSettimanale() {
  if (isPlaceholder_(CONFIG.SHEET_ID)) {
    throw new Error('CONFIG.SHEET_ID non configurato. Inserisci l\'ID del foglio Google in backend/Code.gs.');
  }

  const spreadsheet = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  let sheet = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);

  // Fallback automatico per GID (1917733131) nel caso la scheda venga rinominata
  if (!sheet && CONFIG.SHEET_GID) {
    const allSheets = spreadsheet.getSheets();
    for (let s = 0; s < allSheets.length; s++) {
      if (allSheets[s].getSheetId() === Number(CONFIG.SHEET_GID)) {
        sheet = allSheets[s];
        break;
      }
    }
  }

  if (!sheet) {
    throw new Error('Scheda "' + CONFIG.SHEET_NAME + '" (gid ' + CONFIG.SHEET_GID + ') non trovata nel foglio Google.');
  }

  const values = sheet.getDataRange().getDisplayValues();
  if (!values || values.length === 0) {
    return {
      sheetName: CONFIG.SHEET_NAME,
      dates: [],
      zones: []
    };
  }

  // Riga 1: intestazione delle date dalla colonna C (indice 2) fino all'ultima colonna valorizzata
  const headerRow = values[0];
  const dateColumns = [];

  for (let col = 2; col < headerRow.length; col++) {
    const dateLabel = String(headerRow[col] || '').trim().replace(/\s+/g, ' ');
    if (dateLabel !== '') {
      dateColumns.push({
        colIndex: col,
        label: dateLabel
      });
    }
  }

  const dates = dateColumns.map(function (item) {
    return item.label;
  });

  const zones = [];

  // Righe dati: dalla riga 2 (indice 1) fino all'ultima riga
  for (let rowIdx = 1; rowIdx < values.length; rowIdx++) {
    const row = values[rowIdx];
    const rawZone = String(row[0] || '').trim().replace(/\s+/g, ' ');
    const rawStreets = String(row[1] || '');

    // Salta righe vuote o righe di intestazione ripetute ("COMUNE DI RAFFADALI")
    if (!rawZone || rawStreets.toUpperCase().indexOf('COMUNE DI RAFFADALI') !== -1) {
      continue;
    }

    const zoneId = normalizzaIdZona_(rawZone);
    if (!zoneId) {
      continue;
    }

    const streets = normalizzaVie_(rawStreets);
    const shifts = [];

    for (let d = 0; d < dateColumns.length; d++) {
      const colInfo = dateColumns[d];
      const cellValue = String(row[colInfo.colIndex] || '').trim();
      if (!cellValue) {
        continue;
      }

      const parsedShift = analizzaCellaTurno_(colInfo.label, cellValue);
      if (parsedShift) {
        shifts.push(parsedShift);
      }
    }

    zones.push({
      id: zoneId,
      tagKey: 'zone_' + zoneId,
      name: rawZone,
      streets: streets,
      shifts: shifts
    });
  }

  return {
    sheetName: CONFIG.SHEET_NAME,
    dates: dates,
    zones: zones
  };
}

/**
 * Funzione da associare a un trigger temporizzato (es. ogni 30 o 60 minuti).
 * Confronta i turni attuali con la memoria salvata per singola zona in PropertiesService
 * e invia notifiche push OneSignal solo agli utenti iscritti a quella zona.
 */
function controllaTurniErogazione() {
  const dati = estraiDatiSettimanale();
  const props = PropertiesService.getScriptProperties();

  let notificheInviate = 0;
  let zoneInizializzate = 0;

  for (let i = 0; i < dati.zones.length; i++) {
    const zona = dati.zones[i];
    const stateKey = CONFIG.STATE_KEY_PREFIX + zona.id;
    const statoPrecedenteRaw = props.getProperty(stateKey);
    const statoAttuale = costruisciMappaStato_(zona.shifts);

    // Prima inizializzazione per questa zona (memoria vuota)
    if (!statoPrecedenteRaw) {
      if (!CONFIG.NOTIFICA_AL_PRIMO_AVVIO) {
        props.setProperty(stateKey, JSON.stringify(statoAttuale));
        zoneInizializzate++;
        continue;
      }
    }

    const statoPrecedente = statoPrecedenteRaw ? JSON.parse(statoPrecedenteRaw) : {};
    const eventi = rilevaCambiamentiZona_(zona, statoPrecedente, statoAttuale);

    if (eventi.length === 0) {
      // Aggiorna comunque lo stato se la settimana è cambiata (es. rimozione date passate)
      if (JSON.stringify(statoPrecedente) !== JSON.stringify(statoAttuale)) {
        props.setProperty(stateKey, JSON.stringify(statoAttuale));
      }
      continue;
    }

    let tuttiInviati = true;
    for (let e = 0; e < eventi.length; e++) {
      const evento = eventi[e];
      const esito = inviaNotificaOneSignal_(zona.tagKey, evento.title, evento.body, {
        zoneId: zona.id,
        zoneName: zona.name,
        tagKey: zona.tagKey,
        eventType: evento.kind,
        shiftDate: evento.date
      });

      if (esito.ok) {
        notificheInviate++;
      } else {
        tuttiInviati = false;
        Logger.log('[ERRORE PUSH] Zona ' + zona.name + ' (' + evento.date + '): ' + esito.error);
      }
    }

    // Persiste il nuovo stato solo se l'invio è riuscito, così eventuali errori temporanei vengono ritentati
    if (tuttiInviati) {
      props.setProperty(stateKey, JSON.stringify(statoAttuale));
    }
  }

  Logger.log(
    'Controllo completato. Zone analizzate: ' + dati.zones.length +
    ' | Zone inizializzate silenziosamente: ' + zoneInizializzate +
    ' | Notifiche inviate: ' + notificheInviate
  );
}

/**
 * Confronta lo stato precedente con quello attuale di una zona e genera gli eventi push:
 * 1. Nuovo orario inserito per una data.
 * 2. Orario modificato rispetto a quello già notificato.
 * 3. Turno già programmato sostituito da un avviso testuale (es. rinvio/guasto),
 *    oppure aggiornamento del testo dell'avviso.
 *
 * @param {Object} zona
 * @param {Object} statoPrecedente
 * @param {Object} statoAttuale
 * @returns {Array<{ kind: string, date: string, title: string, body: string }>}
 */
function rilevaCambiamentiZona_(zona, statoPrecedente, statoAttuale) {
  const eventi = [];
  const dates = Object.keys(statoAttuale);

  for (let i = 0; i < dates.length; i++) {
    const dateLabel = dates[i];
    const curr = statoAttuale[dateLabel];
    const prev = statoPrecedente[dateLabel];

    if (curr.type === 'time') {
      if (!prev) {
        // Caso 1: nuovo orario inserito
        eventi.push({
          kind: 'new_time',
          date: dateLabel,
          title: 'Nuovo turno idrico — ' + zona.name,
          body: 'Erogazione prevista ' + dateLabel + ' alle ' + curr.value + '.'
        });
      } else if (prev.type === 'time' && prev.value !== curr.value) {
        // Caso 2: orario modificato
        eventi.push({
          kind: 'changed_time',
          date: dateLabel,
          title: 'Orario aggiornato — ' + zona.name,
          body: 'Nuovo orario per ' + dateLabel + ': ' + curr.value + ' (precedente: ' + prev.value + ').'
        });
      } else if (prev.type === 'notice') {
        // Un avviso precedente è stato sostituito da un orario confermato
        eventi.push({
          kind: 'restored_time',
          date: dateLabel,
          title: 'Turno confermato — ' + zona.name,
          body: 'Erogazione confermata ' + dateLabel + ' alle ' + curr.value + '.'
        });
      }
    } else if (curr.type === 'notice') {
      // Caso 3: nuovo avviso/rinvio oppure aggiornamento del testo dell'avviso
      if (!prev || prev.type !== 'notice' || prev.value !== curr.value) {
        eventi.push({
          kind: 'notice_update',
          date: dateLabel,
          title: 'Avviso erogazione — ' + zona.name,
          body: dateLabel + ': ' + curr.value
        });
      }
    }
  }

  return eventi;
}

/**
 * Invia una notifica push filtrata per tag tramite OneSignal REST API.
 *
 * @param {string} tagKey Es. "zone_ZONA_8"
 * @param {string} title Titolo della notifica
 * @param {string} body Testo della notifica
 * @param {Object} [extraData] Metadati opzionali
 * @returns {{ ok: boolean, status?: number, response?: string, error?: string }}
 */
function inviaNotificaOneSignal_(tagKey, title, body, extraData) {
  if (isPlaceholder_(CONFIG.ONESIGNAL_APP_ID) || isPlaceholder_(CONFIG.ONESIGNAL_REST_API_KEY)) {
    return {
      ok: false,
      error: 'Credenziali OneSignal non configurate in CONFIG (ONESIGNAL_APP_ID / ONESIGNAL_REST_API_KEY).'
    };
  }

  const mergedData = Object.assign({ tagKey: tagKey, badge: true }, extraData || {});

  const payload = {
    app_id: CONFIG.ONESIGNAL_APP_ID,
    target_channel: 'push',
    filters: [
      {
        field: 'tag',
        key: tagKey,
        relation: '=',
        value: 'true'
      }
    ],
    headings: {
      it: title,
      en: title
    },
    contents: {
      it: body,
      en: body
    },
    ios_badgeType: 'Increase',
    ios_badgeCount: 1,
    data: mergedData
  };

  if (CONFIG.PWA_URL && CONFIG.PWA_URL.indexOf('<utente>') === -1) {
    payload.url = CONFIG.PWA_URL;
  }

  const options = {
    method: 'post',
    contentType: 'application/json; charset=utf-8',
    headers: {
      Authorization: 'Key ' + CONFIG.ONESIGNAL_REST_API_KEY
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  try {
    const response = UrlFetchApp.fetch(ONESIGNAL_API_URL, options);
    const status = response.getResponseCode();
    const responseText = response.getContentText();

    if (status >= 200 && status < 300) {
      return { ok: true, status: status, response: responseText };
    }

    return {
      ok: false,
      status: status,
      error: 'HTTP ' + status + ' — ' + responseText
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}

/* ============================================================================
 * FUNZIONI DI UTILITÀ PER TEST MANUALI DALL'EDITOR APPS SCRIPT
 * ========================================================================== */

/**
 * Testa la lettura e il parsing del foglio Google stampando un riepilogo nei log.
 */
function testLetturaFoglio() {
  const dati = estraiDatiSettimanale();
  Logger.log('Scheda: ' + dati.sheetName);
  Logger.log('Date trovate (' + dati.dates.length + '): ' + JSON.stringify(dati.dates));
  Logger.log('Zone valide estratte: ' + dati.zones.length);

  for (let i = 0; i < Math.min(dati.zones.length, 5); i++) {
    Logger.log('Esempio zona [' + (i + 1) + ']: ' + JSON.stringify(dati.zones[i], null, 2));
  }
}

/**
 * Cancella tutta la memoria delle notifiche (chiavi STATE_*) da PropertiesService.
 * Utile per rieseguire test da zero o ripulire vecchie chiavi.
 */
function resettaMemoriaNotifiche() {
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties();
  const keys = Object.keys(allProps);
  let rimosse = 0;

  for (let i = 0; i < keys.length; i++) {
    if (keys[i].indexOf(CONFIG.STATE_KEY_PREFIX) === 0) {
      props.deleteProperty(keys[i]);
      rimosse++;
    }
  }

  Logger.log('Memoria notifiche resettata. Chiavi rimosse: ' + rimosse);
}

/**
 * Invia una notifica push di prova agli utenti iscritti a una specifica zona.
 * Se eseguita direttamente dall'editor senza parametri, usa "zone_ZONA_8".
 *
 * @param {string} [tagKey] Es. "zone_ZONA_8"
 */
function testInvioPushZona(tagKey) {
  const targetTag = tagKey || 'zone_ZONA_8';
  const nomeZona = targetTag.replace(/^zone_/, '').replace(/_/g, ' ');
  const esito = inviaNotificaOneSignal_(
    targetTag,
    'Test notifica — ' + nomeZona,
    'Le notifiche push di Turni Idrici Raffadali per ' + nomeZona + ' funzionano correttamente.',
    { test: true, tagKey: targetTag }
  );

  Logger.log('Risultato testInvioPushZona(' + targetTag + '): ' + JSON.stringify(esito, null, 2));
}

/* ============================================================================
 * HELPER PRIVATI DI PARSING E NORMALIZZAZIONE
 * ========================================================================== */

/**
 * Normalizza il codice zona in un identificatore sicuro per ID e tag OneSignal.
 * Esempio: "ZONA 8" -> "ZONA_8", "ZONA 11A" -> "ZONA_11A"
 *
 * @param {string} rawZone
 * @returns {string}
 */
function normalizzaIdZona_(rawZone) {
  return String(rawZone || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Normalizza l'elenco delle vie rimuovendo newline e spazi multipli.
 *
 * @param {string} rawStreets
 * @returns {string}
 */
function normalizzaVie_(rawStreets) {
  return String(rawStreets || '')
    .replace(/,\s*[\r\n]+/g, ', ')
    .replace(/[\r\n]+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/,{2,}/g, ',')
    .replace(/^,\s*|\s*,$/g, '')
    .trim();
}

/**
 * Classifica il contenuto di una cella turno come "time" oppure "notice".
 * Normalizza orari del tipo "8.00.00", "8.00", "08:00" nel formato "HH:MM".
 *
 * @param {string} dateLabel
 * @param {string} rawValue
 * @returns {{ date: string, rawValue: string, timeFormatted: (string|null), type: ('time'|'notice') }}
 */
function analizzaCellaTurno_(dateLabel, rawValue) {
  const cleanValue = String(rawValue || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanValue) {
    return null;
  }

  const timeMatch = cleanValue.match(TIME_REGEX);
  const isExplicitNotice = NOTICE_KEYWORDS_REGEX.test(cleanValue);

  if (timeMatch && !isExplicitNotice) {
    const hours = parseInt(timeMatch[1], 10);
    const minutes = parseInt(timeMatch[2], 10);

    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      const formatted = pad2_(hours) + ':' + pad2_(minutes);
      return {
        date: dateLabel,
        rawValue: cleanValue,
        timeFormatted: formatted,
        type: 'time'
      };
    }
  }

  return {
    date: dateLabel,
    rawValue: cleanValue,
    timeFormatted: null,
    type: 'notice'
  };
}

/**
 * Crea una mappa compatta { [date]: { type, value } } per il confronto di stato.
 *
 * @param {Array<Object>} shifts
 * @returns {Object}
 */
function costruisciMappaStato_(shifts) {
  const map = {};
  for (let i = 0; i < shifts.length; i++) {
    const s = shifts[i];
    map[s.date] = {
      type: s.type,
      value: s.type === 'time' ? s.timeFormatted : s.rawValue
    };
  }
  return map;
}

/**
 * Formatta un numero a 2 cifre con zero iniziale.
 *
 * @param {number} n
 * @returns {string}
 */
function pad2_(n) {
  return n < 10 ? '0' + n : String(n);
}

/**
 * Verifica se un valore di configurazione contiene ancora un placeholder.
 *
 * @param {string} value
 * @returns {boolean}
 */
function isPlaceholder_(value) {
  return !value || String(value).indexOf('INSERISCI_QUI') !== -1;
}
