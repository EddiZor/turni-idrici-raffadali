/**
 * Turni Idrici Raffadali — Lettore Diretto Foglio Google Ufficiale (CSV pubblico)
 *
 * Legge in sola lettura la scheda SETTIMANALE direttamente dall'endpoint pubblico
 * `/export?format=csv` di Google Sheets (CORS abilitato) e produce lo stesso payload
 * JSON restituito da backend/Code.gs:
 *   { updatedAt, sheetName, source, dates, zones }
 */

const TIME_REGEX = /\b(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?\b/;

/**
 * Parser CSV RFC 4180 completo: gestisce celle multiriga tra virgolette,
 * virgolette doppie escapate ("") e fine riga CRLF/LF.
 *
 * @param {string} csvText
 * @returns {string[][]}
 */
export function parseCsv(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function normalizeZoneId(rawZone) {
  return String(rawZone || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeStreets(rawStreets) {
  return String(rawStreets || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' — ')
    .replace(/\s+,/g, ',')
    .replace(/,{2,}/g, ',')
    .trim();
}

function parseShiftCell(dateLabel, cellValue) {
  const cleaned = String(cellValue || '')
    .replace(/\r\n?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return null;
  }

  const timeMatch = cleaned.match(TIME_REGEX);
  if (timeMatch) {
    const hours = parseInt(timeMatch[1], 10);
    const minutes = parseInt(timeMatch[2], 10);
    if (!Number.isNaN(hours) && !Number.isNaN(minutes) && hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      const hh = hours < 10 ? `0${hours}` : `${hours}`;
      const mm = minutes < 10 ? `0${minutes}` : `${minutes}`;
      return {
        date: dateLabel,
        rawValue: cleaned,
        timeFormatted: `${hh}:${mm}`,
        type: 'time'
      };
    }
  }

  return {
    date: dateLabel,
    rawValue: cleaned,
    timeFormatted: null,
    type: 'notice'
  };
}

/**
 * Converte il testo CSV della scheda SETTIMANALE nel payload JSON normalizzato.
 *
 * @param {string} csvText
 * @param {{ sheetName?: string }} [options]
 */
export function parseScheduleCsv(csvText, { sheetName = 'SETTIMANALE' } = {}) {
  const rows = parseCsv(csvText);
  if (!rows || rows.length === 0) {
    throw new Error('Foglio Google vuoto o non leggibile.');
  }

  // Trova la prima riga di intestazione con date dalla colonna C (indice 2)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const colB = String(rows[i][1] || '').toUpperCase();
    const hasDatesInC = String(rows[i][2] || '').trim() !== '';
    if (colB.includes('RAFFADALI') || hasDatesInC) {
      headerRowIdx = i;
      break;
    }
  }

  const headerRow = rows[headerRowIdx] || [];
  const dateColumns = [];

  for (let col = 2; col < headerRow.length; col++) {
    const dateLabel = String(headerRow[col] || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (dateLabel !== '') {
      dateColumns.push({ colIndex: col, label: dateLabel });
    }
  }

  if (dateColumns.length === 0) {
    throw new Error('Nessuna colonna data trovata nella scheda del foglio Google.');
  }

  const dates = dateColumns.map((d) => d.label);
  const zones = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const rawZone = String(row[0] || '').replace(/\s+/g, ' ').trim();
    const rawStreets = String(row[1] || '');

    // Salta righe vuote o intestazioni ripetute ("COMUNE DI RAFFADALI")
    if (!rawZone || rawStreets.toUpperCase().includes('COMUNE DI RAFFADALI')) {
      continue;
    }

    const zoneId = normalizeZoneId(rawZone);
    if (!zoneId) continue;

    const streets = normalizeStreets(rawStreets);
    const shifts = [];

    for (const colInfo of dateColumns) {
      const cellValue = String(row[colInfo.colIndex] || '').trim();
      if (!cellValue) continue;

      const parsedShift = parseShiftCell(colInfo.label, cellValue);
      if (parsedShift) {
        shifts.push(parsedShift);
      }
    }

    zones.push({
      id: zoneId,
      tagKey: `zone_${zoneId}`,
      name: rawZone,
      streets,
      shifts
    });
  }

  if (zones.length === 0) {
    throw new Error('Nessuna zona trovata nel foglio Google.');
  }

  return {
    updatedAt: new Date().toISOString(),
    sheetName,
    source: 'google-sheet-direct',
    dates,
    zones
  };
}

/**
 * Scarica e analizza la scheda pubblica direttamente da Google Sheets.
 *
 * @param {string} sheetId
 * @param {string} gid
 * @param {number} timeoutMs
 */
export async function fetchGoogleSheetSchedule(sheetId, gid, timeoutMs = 12000) {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    sheetId
  )}/export?format=csv&gid=${encodeURIComponent(gid)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Errore HTTP ${response.status} dal foglio Google.`);
    }

    const csvText = await response.text();
    // Se il foglio fosse diventato privato, Google restituisce una pagina HTML di login
    if (/^\s*<!doctype html|^\s*<html/i.test(csvText)) {
      throw new Error('Il foglio Google richiede l’accesso (non è più pubblico in sola lettura).');
    }

    return parseScheduleCsv(csvText, { sheetName: 'SETTIMANALE' });
  } finally {
    clearTimeout(timer);
  }
}
