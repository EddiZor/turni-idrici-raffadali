/**
 * Turni Idrici Raffadali — Motore di ricerca intelligente per vie e zone
 *
 * Funzionalità:
 * - Tollerante a prefissi stradali omessi o diversi ("lenin" -> "Via Lenin",
 *   "via umberto" -> "Corso Umberto", "c.da buagimi" -> "Contrada Buagimi").
 * - Normalizzazione codici alfanumerici con spazi/barre/trattini/punti
 *   ("f16", "f 16", "f/16", "b 12", "b/12", "b-12").
 * - Riconoscimento intervalli numerici di vie ("Tratto compreso tra Via B/1 a Via B/9"
 *   risponde anche a "B5", "B 5", "B/5").
 * - Tolleranza a errori di battitura, trasposizioni e doppie consonanti
 *   (Damerau-Levenshtein + confronto doppie collassate + confronto compatto senza spazi).
 * - Generazione suggerimenti ordinati per rilevanza ("Forse cercavi...") con zona associata.
 */

const ODONYM_PREFIXES = new Set([
  'via',
  'viale',
  'vle',
  'piazza',
  'pza',
  'pzza',
  'piazzale',
  'piazzetta',
  'corso',
  'cso',
  'largo',
  'lgo',
  'contrada',
  'cda',
  'cortile',
  'cort',
  'traversa',
  'trav',
  'vicolo',
  'vico',
  'strada',
  'str',
  'salita',
  'discesa',
  'rione',
  'sp',
  'sv',
  'provinciale',
  'vicinale'
]);

const ODONYM_CANONICAL = {
  via: 'via',
  viale: 'viale',
  vle: 'viale',
  piazza: 'piazza',
  pza: 'piazza',
  pzza: 'piazza',
  piazzale: 'piazza',
  piazzetta: 'piazza',
  corso: 'corso',
  cso: 'corso',
  largo: 'largo',
  lgo: 'largo',
  contrada: 'contrada',
  cda: 'contrada',
  cortile: 'cortile',
  cort: 'cortile',
  traversa: 'traversa',
  trav: 'traversa',
  vicolo: 'vicolo',
  vico: 'vicolo',
  strada: 'strada',
  str: 'strada',
  salita: 'salita',
  discesa: 'discesa',
  rione: 'rione',
  sp: 'provinciale',
  sv: 'vicinale',
  provinciale: 'provinciale',
  vicinale: 'vicinale'
};

function canonicalPrefix(token) {
  return ODONYM_CANONICAL[token] || token;
}

const CONNECTOR_WORDS = new Set([
  'di',
  'del',
  'della',
  'dello',
  'dei',
  'degli',
  'delle',
  'da',
  'dal',
  'dalla',
  'a',
  'ad',
  'al',
  'alla',
  'in',
  'e',
  'ed',
  'o',
  'tra',
  'fra',
  'tratto',
  'compreso',
  'parte',
  'lato'
]);

/**
 * Normalizza una stringa per confronti di base: minuscolo, senza accenti, spazi compattati.
 */
export function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’'`´]/g, "'")
    .trim();
}

/**
 * Normalizza abbreviazioni stradali punteggiate/barrate prima della tokenizzazione
 * (es. "c.da" -> "cda", "c/da" -> "cda", "p.zza" -> "pzza", "c.so" -> "cso", "v.le" -> "vle").
 */
function normalizeAbbreviations(text) {
  return normalizeText(text)
    .replace(/\bc\s*[./]\s*da\b/g, 'cda')
    .replace(/\bp\s*\.\s*zza\b/g, 'pzza')
    .replace(/\bp\s*\.\s*za\b/g, 'pza')
    .replace(/\bc\s*\.\s*so\b/g, 'cso')
    .replace(/\bv\s*\.\s*le\b/g, 'vle')
    .replace(/\bl\s*\.\s*go\b/g, 'lgo')
    .replace(/\bs\s*\.\s*p\b\.?\s*(\d+)/g, 'sp $1')
    .replace(/\bsp(\d+)\b/g, 'sp $1')
    .replace(/\bs\s*\.\s*p\b\.?/g, 'sp')
    .replace(/\bs\s*\.\s*v\b\.?/g, 'sv')
    .replace(/\btrav\s*\./g, 'trav')
    .replace(/\bcort\s*\./g, 'cort')
    .replace(/\bv\s*\.(?=\s|$)/g, 'via');
}

/**
 * Collassa le lettere doppie consecutive ("cappuccini" -> "capucini", "lennin" -> "lenin")
 * per tollerare facilmente gli errori tipici sulle doppie in italiano.
 */
function collapseDoubles(str) {
  return String(str || '').replace(/([a-z])\1+/g, '$1');
}

/**
 * Rimuove tutti gli spazi e la punteggiatura, lasciando solo caratteri alfanumerici.
 */
function compactAlnum(str) {
  return normalizeAbbreviations(str).replace(/[^a-z0-9]/g, '');
}

/**
 * Spezza una stringa normalizzata in token alfanumerici, fondendo eventuali codici
 * separati da "/" o "-" come "b/12" -> "b12" e mantenendo anche i singoli pezzi utili.
 */
function tokenize(text) {
  const prep = normalizeAbbreviations(text);
  // Sostituisce separatori con spazi preservando lettere e numeri
  const rawTokens = prep
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return rawTokens;
}

/**
 * Estrae codici stradali alfanumerici canonici (es. "Via F/16", "B 12", "B-9", "F16").
 * Restituisce array di { letter, num, suffix, key, display }.
 */
export function extractAlphaNumCodes(text, { isQuery = false } = {}) {
  const prep = normalizeAbbreviations(text);
  const results = [];
  const seen = new Set();

  const pushCode = (letter, numStr, suffix = '') => {
    const l = letter.toLowerCase();
    const num = parseInt(numStr, 10);
    if (Number.isNaN(num)) {
      return;
    }
    const suf = (suffix || '').toLowerCase();
    const key = `${l}${num}${suf}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        letter: l,
        num,
        suffix: suf,
        key,
        display: `${l.toUpperCase()}/${num}${suf ? suf.toUpperCase() : ''}`
      });
    }
  };

  // 1) Forme compatte o con separatore esplicito (/, -, ., _): es. F16, F/16, B-12, B.12
  const tightRegex = /(?:^|[\s,(;])([a-z])\s*[/.\-_]?\s*(\d{1,3})([a-z])?(?=$|[\s,);.])/gi;
  let m;
  while ((m = tightRegex.exec(prep)) !== null) {
    const fullMatch = m[0].trim();
    const letter = m[1].toLowerCase();
    const numStr = m[2];
    const suffix = m[3] || '';
    const hasSpaceOnly = /^[a-z]\s+\d/.test(fullMatch);

    if (hasSpaceOnly && !isQuery) {
      // Nel testo del foglio evita falsi positivi come "a 10" o "e 5", salvo se preceduto da "via"/"traversa"/"zona"
      const before = prep.slice(Math.max(0, m.index - 12), m.index + 1);
      const precededByStreetHint = /\b(via|viale|traversa|trav|cortile|vicolo|vico|zona)\s*$/.test(before);
      const isItalianConnector = letter === 'a' || letter === 'e' || letter === 'o' || letter === 'i';
      if (isItalianConnector && !precededByStreetHint) {
        continue;
      }
    }

    // Evita di trattare "zona 8" come codice lettera "a8"
    if (letter === 'z' && /\bzona\s*\d/.test(prep.slice(Math.max(0, m.index - 4), m.index + 10))) {
      continue;
    }

    pushCode(letter, numStr, suffix);
  }

  return results;
}

/**
 * Estrae intervalli di vie alfanumeriche presenti nei testi del foglio,
 * es. "Tratto compreso tra Via B/1 a Via B/9", "da Via F1 a F16", "Via B/1 - B/9".
 */
export function extractStreetRanges(text) {
  const prep = normalizeAbbreviations(text);
  const ranges = [];
  const rangeRegex =
    /\b(?:via\s+)?([a-z])[\s/.\-_]*(\d{1,3})\b\s*(?:\b(?:a|ad|al|alla|fino\s+a|e)\b|[-–—])\s*(?:via\s+)?([a-z])?[\s/.\-_]*(\d{1,3})\b/gi;

  let m;
  while ((m = rangeRegex.exec(prep)) !== null) {
    const letter1 = m[1].toLowerCase();
    const start = parseInt(m[2], 10);
    const letter2 = (m[3] || letter1).toLowerCase();
    const end = parseInt(m[4], 10);

    if (
      letter1 === letter2 &&
      !Number.isNaN(start) &&
      !Number.isNaN(end) &&
      start <= end &&
      end - start <= 150
    ) {
      ranges.push({
        letter: letter1,
        start,
        end,
        label: `${letter1.toUpperCase()}/${start}–${letter1.toUpperCase()}/${end}`
      });
    }
  }

  return ranges;
}

/**
 * Estrae il codice zona da una query o nome zona (es. "ZONA 8" -> "8", "ZONA 11A" -> "11a", "11 a" -> "11a").
 */
function extractZoneCode(text) {
  const prep = normalizeAbbreviations(text);
  // Es. "zona 11a", "zona 11 a", "zona8", "z 8", "z8"
  const withPrefix = prep.match(/^(?:zona|z)\s*[-./]?\s*(\d{1,2})\s*([a-z])?$/i);
  if (withPrefix) {
    return `${withPrefix[1]}${(withPrefix[2] || '').toLowerCase()}`;
  }
  // Es. "11a", "11 a", "8"
  const bare = prep.match(/^(\d{1,2})\s*([a-z])?$/i);
  if (bare) {
    return `${bare[1]}${(bare[2] || '').toLowerCase()}`;
  }
  return null;
}

/**
 * Distanza di Damerau-Levenshtein (Optimal String Alignment):
 * conta inserimenti, cancellazioni, sostituzioni e trasposizioni adiacenti come costo 1.
 */
export function damerauLevenshtein(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  const lenA = s.length;
  const lenB = t.length;

  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;
  if (s === t) return 0;

  const dp = Array.from({ length: lenA + 1 }, () => new Array(lenB + 1).fill(0));

  for (let i = 0; i <= lenA; i++) dp[i][0] = i;
  for (let j = 0; j <= lenB; j++) dp[0][j] = j;

  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,      // cancellazione
        dp[i][j - 1] + 1,      // inserimento
        dp[i - 1][j - 1] + cost // sostituzione
      );

      if (
        i > 1 &&
        j > 1 &&
        s[i - 1] === t[j - 2] &&
        s[i - 2] === t[j - 1]
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // trasposizione
      }

      dp[i][j] = val;
    }
  }

  return dp[lenA][lenB];
}

/**
 * Calcola la soglia massima di errori accettabili in base alla lunghezza del termine.
 */
function maxAllowedDistance(len) {
  if (len <= 2) return 0;
  if (len <= 4) return 1;
  if (len <= 8) return 2;
  return 3;
}

/**
 * Confronta un singolo termine di ricerca con un singolo token del candidato.
 * Restituisce { score, kind } dove score è in [0..100] e kind è 'exact'|'prefix'|'substring'|'fuzzy'|'none'.
 */
function matchToken(queryToken, targetToken) {
  if (!queryToken || !targetToken) {
    return { score: 0, kind: 'none' };
  }

  if (queryToken === targetToken) {
    return { score: 100, kind: 'exact' };
  }

  // Prefisso (es. "cur" -> "curiel", "umb" -> "umberto")
  if (targetToken.startsWith(queryToken)) {
    const ratio = queryToken.length / targetToken.length;
    return { score: Math.round(86 + ratio * 10), kind: 'prefix' };
  }

  // Sottostringa per query >= 3 caratteri
  if (queryToken.length >= 3 && targetToken.includes(queryToken)) {
    const ratio = queryToken.length / targetToken.length;
    return { score: Math.round(74 + ratio * 10), kind: 'substring' };
  }

  // Per token puramente numerici niente fuzzy arbitrario (evita che "8" corrisponda a "9")
  if (/^\d+$/.test(queryToken) || /^\d+$/.test(targetToken)) {
    return { score: 0, kind: 'none' };
  }

  // Confronto con doppie collassate ("lennin" == "lenin", "buaggimi" == "buagimi", "matteoti" == "matteotti")
  const qCollapsed = collapseDoubles(queryToken);
  const tCollapsed = collapseDoubles(targetToken);
  if (qCollapsed.length >= 3 && qCollapsed === tCollapsed) {
    return { score: 88, kind: 'fuzzy' };
  }
  if (qCollapsed.length >= 4 && tCollapsed.startsWith(qCollapsed)) {
    return { score: 80, kind: 'fuzzy' };
  }

  // Distanza di Damerau-Levenshtein
  const minLen = Math.min(queryToken.length, targetToken.length);
  const maxLen = Math.max(queryToken.length, targetToken.length);
  const limit = maxAllowedDistance(minLen);
  if (limit === 0 || Math.abs(queryToken.length - targetToken.length) > limit) {
    // Controlla comunque se il prefisso del target è molto simile alla query (es. "garibad" -> "garibaldi")
    if (queryToken.length >= 4 && targetToken.length > queryToken.length) {
      const targetPrefix = targetToken.slice(0, queryToken.length);
      const prefixDist = damerauLevenshtein(queryToken, targetPrefix);
      if (prefixDist <= 1) {
        return { score: 70, kind: 'fuzzy' };
      }
    }
    return { score: 0, kind: 'none' };
  }

  const dist = Math.min(
    damerauLevenshtein(queryToken, targetToken),
    damerauLevenshtein(qCollapsed, tCollapsed)
  );

  if (dist <= limit) {
    // Evita falsi positivi tra parole corte completamente diverse (es. "roma" vs "moro" ha dist 2 ma limit=1)
    const similarity = 1 - dist / maxLen;
    if (similarity < 0.55) {
      return { score: 0, kind: 'none' };
    }
    const score = Math.round(58 + similarity * 26);
    return { score, kind: 'fuzzy' };
  }

  return { score: 0, kind: 'none' };
}

/**
 * Divide l'elenco vie di una zona in singole voci strutturate e indicizzate.
 */
function parseZoneStreets(streetsText) {
  const raw = String(streetsText || '').trim();
  if (!raw) {
    return [];
  }

  const segments = raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return segments.map((label) => {
    const tokens = tokenize(label);
    const coreTokens = tokens.filter((t) => !ODONYM_PREFIXES.has(t) && !CONNECTOR_WORDS.has(t));
    const effectiveCore = coreTokens.length > 0 ? coreTokens : tokens;
    const prefixTokens = tokens.filter((t) => ODONYM_PREFIXES.has(t));
    const codes = extractAlphaNumCodes(label, { isQuery: false });
    const ranges = extractStreetRanges(label);
    const coreCompact = effectiveCore.join('');
    const fullCompact = compactAlnum(label);

    return {
      label,
      normalized: normalizeText(label),
      tokens,
      coreTokens: effectiveCore,
      prefixTokens,
      codes,
      ranges,
      coreCompact,
      fullCompact
    };
  });
}

/**
 * Costruisce un indice leggero in memoria per tutte le zone caricate.
 */
export function buildSearchIndex(zones) {
  return (zones || []).map((zone) => {
    const zoneNameNorm = normalizeText(zone.name);
    const zoneCompact = compactAlnum(zone.name);
    const zoneCode = extractZoneCode(zone.name);
    const streetEntries = parseZoneStreets(zone.streets);

    return {
      zone,
      zoneNameNorm,
      zoneCompact,
      zoneCode,
      zoneTokens: tokenize(zone.name),
      streetEntries
    };
  });
}

/**
 * Valuta quanto una singola voce stradale corrisponde alla query analizzata.
 */
function scoreStreetEntry(entry, parsedQuery) {
  let bestScore = 0;
  let matchKind = 'none';
  let matchNote = null;
  const matchedTerms = new Set();

  // 1) Corrispondenza su codici alfanumerici (es. "f16", "f 16", "f/16", "b 12", "b/12")
  if (parsedQuery.codes.length > 0) {
    for (const qCode of parsedQuery.codes) {
      // 1a) Match esatto sul codice alfanumerico
      const exactCode = entry.codes.find((c) => c.key === qCode.key);
      if (exactCode) {
        bestScore = Math.max(bestScore, 100);
        matchKind = 'exact';
        matchedTerms.add(exactCode.key);
        continue;
      }

      // 1b) Match dentro un intervallo (es. "B5" / "B 5" dentro "Tratto compreso tra Via B/1 a Via B/9")
      const matchingRange = entry.ranges.find(
        (r) => r.letter === qCode.letter && qCode.num >= r.start && qCode.num <= r.end
      );
      if (matchingRange) {
        bestScore = Math.max(bestScore, 96);
        matchKind = 'range';
        matchNote = `include ${qCode.display}`;
        matchedTerms.add(`${matchingRange.letter}${matchingRange.start}`);
        matchedTerms.add(`${matchingRange.letter}${matchingRange.end}`);
        continue;
      }

      // 1c) Prefisso numerico sulla stessa lettera mentre l'utente sta digitando (es. "b1" -> "Via B/12")
      const prefixCode = entry.codes.find(
        (c) =>
          c.letter === qCode.letter &&
          String(c.num).startsWith(String(qCode.num)) &&
          c.num !== qCode.num
      );
      if (prefixCode && bestScore < 76) {
        bestScore = 76;
        matchKind = 'prefix';
        matchedTerms.add(prefixCode.key);
      }

      // 1d) Codice numerico molto vicino sulla stessa lettera (es. piccolo refuso "f15" quando c'è "Via F/16")
      if (bestScore === 0) {
        const nearbyCode = entry.codes.find(
          (c) => c.letter === qCode.letter && Math.abs(c.num - qCode.num) <= 2
        );
        if (nearbyCode) {
          bestScore = 58;
          matchKind = 'fuzzy';
          matchNote = `simile a ${qCode.display}`;
          matchedTerms.add(nearbyCode.key);
        }
      }
    }

    // Se la query era essenzialmente solo un codice (es. "via f16" o "b 12"), ritorna subito il risultato sui codici
    if (parsedQuery.isCodeOnlyQuery) {
      if (bestScore > 0) {
        return { score: bestScore, kind: matchKind, note: matchNote, matchedTerms: Array.from(matchedTerms) };
      }
      return null;
    }
  }

  // 2) Confronto sui token significativi (senza prefissi stradali obbligatori)
  const queryTerms = parsedQuery.coreTokens;
  if (queryTerms.length === 0) {
    return null;
  }

  let totalScore = 0;
  let matchedCount = 0;
  let hasFuzzy = false;
  let hasNonExact = false;

  for (const qTerm of queryTerms) {
    let bestTermMatch = { score: 0, kind: 'none', target: null };

    // Confronta con i token principali della via
    for (const tToken of entry.coreTokens) {
      const m = matchToken(qTerm, tToken);
      if (m.score > bestTermMatch.score) {
        bestTermMatch = { ...m, target: tToken };
      }
    }

    // Fallback sui token completi (es. se l'utente ha cercato solo "contrada" o "traversa")
    if (bestTermMatch.score === 0) {
      for (const tToken of entry.tokens) {
        const m = matchToken(qTerm, tToken);
        if (m.score > bestTermMatch.score) {
          bestTermMatch = { ...m, target: tToken };
        }
      }
    }

    if (bestTermMatch.score > 0) {
      matchedCount += 1;
      totalScore += bestTermMatch.score;
      if (bestTermMatch.target) {
        matchedTerms.add(bestTermMatch.target);
      }
      if (bestTermMatch.kind === 'fuzzy') {
        hasFuzzy = true;
        hasNonExact = true;
      } else if (bestTermMatch.kind !== 'exact') {
        hasNonExact = true;
      }
    }
  }

  const hasPrefixInfo = parsedQuery.prefixTokens.length > 0 && entry.prefixTokens.length > 0;
  const prefixMatches =
    hasPrefixInfo &&
    parsedQuery.prefixTokens.some((p) =>
      entry.prefixTokens.some((ep) => canonicalPrefix(p) === canonicalPrefix(ep))
    );
  const hasPrefixMismatch = hasPrefixInfo && !prefixMatches;

  // 3) Confronto compatto senza spazi (es. "degasperi" -> "De Gasperi", "sanvito" -> "San Vito", "corsoumberto" -> "Corso Umberto")
  if (parsedQuery.coreCompact.length >= 4) {
    if (entry.coreCompact === parsedQuery.coreCompact || entry.fullCompact === parsedQuery.fullCompact) {
      const compactScore = hasPrefixMismatch ? 94 : 98;
      if (compactScore > bestScore) {
        bestScore = compactScore;
        matchKind = hasPrefixMismatch ? 'fuzzy' : 'exact';
      }
    } else if (
      entry.coreCompact.includes(parsedQuery.coreCompact) ||
      entry.fullCompact.includes(parsedQuery.fullCompact)
    ) {
      const compactScore = hasPrefixMismatch ? 86 : 90;
      if (compactScore > bestScore) {
        bestScore = compactScore;
        matchKind = hasPrefixMismatch ? 'fuzzy' : 'substring';
      }
    } else if (
      matchedCount === 0 &&
      Math.abs(entry.coreCompact.length - parsedQuery.coreCompact.length) <= 2
    ) {
      const compactDist = damerauLevenshtein(
        collapseDoubles(parsedQuery.coreCompact),
        collapseDoubles(entry.coreCompact)
      );
      if (compactDist <= 2 && parsedQuery.coreCompact.length >= 5) {
        bestScore = Math.max(bestScore, 72 - compactDist * 6);
        matchKind = 'fuzzy';
      }
    }
  }

  // Calcola il punteggio aggregato dai termini
  if (matchedCount > 0) {
    const coverage = matchedCount / queryTerms.length;
    // Verifica anche il caso inverso: la query ha nome+cognome (es. "Via Vladimir Lenin" da GPS o utente)
    // mentre il foglio ha solo il cognome ("Via Lenin"): tutti i token principali della via risultano coperti.
    const entryCoreFullyCovered =
      entry.coreTokens.length > 0 &&
      entry.coreTokens.every((t) => matchedTerms.has(t)) &&
      entry.coreTokens.some((t) => t.length >= 4);

    // Richiede tutti i termini se la query ha 1-2 parole significative; >= 60% se 3+ parole;
    // oppure copertura completa di tutti i token significativi della via (es. "Via Giuseppe Garibaldi" -> "Via Garibaldi")
    const enoughCoverage =
      (queryTerms.length <= 2 ? matchedCount === queryTerms.length : coverage >= 0.6) ||
      entryCoreFullyCovered;

    if (enoughCoverage) {
      let avgScore =
        matchedCount < queryTerms.length && entryCoreFullyCovered
          ? Math.min(92, Math.round(totalScore / matchedCount) - 6)
          : totalScore / queryTerms.length;

      // Piccolo bonus se anche il prefisso stradale digitato dall'utente coincide (es. "corso umberto" > "via umberto")
      if (hasPrefixInfo) {
        if (prefixMatches) {
          avgScore = Math.min(100, avgScore + 3);
        } else {
          // Prefisso diverso (es. "via umberto" per "Corso Umberto"): resta un ottimo match, ma segnalato come simile
          avgScore = Math.max(60, avgScore - 4);
          hasFuzzy = true;
        }
      }

      const rounded = Math.round(avgScore);
      if (rounded > bestScore) {
        bestScore = rounded;
        matchKind = hasFuzzy
          ? 'fuzzy'
          : matchedCount < queryTerms.length
            ? 'substring'
            : hasNonExact
              ? 'prefix'
              : 'exact';
      }
    }
  }

  if (bestScore < 55) {
    return null;
  }

  return {
    score: bestScore,
    kind: matchKind,
    note: matchNote,
    matchedTerms: Array.from(matchedTerms)
  };
}

/**
 * Valuta corrispondenza sul nome/codice della zona (es. "zona 8", "zona8", "11a", "11 a", "8").
 */
function scoreZoneIdentity(indexedZone, parsedQuery) {
  const { zoneNameNorm, zoneCompact, zoneCode, zoneTokens } = indexedZone;

  if (parsedQuery.zoneCode && zoneCode) {
    if (parsedQuery.zoneCode === zoneCode) {
      return { score: 100, kind: 'exact' };
    }
    // Es. "11" trova "ZONA 11A", "ZONA 11B"...
    if (zoneCode.startsWith(parsedQuery.zoneCode)) {
      return { score: 88, kind: 'prefix' };
    }
  }

  if (parsedQuery.fullCompact && zoneCompact === parsedQuery.fullCompact) {
    return { score: 100, kind: 'exact' };
  }

  if (parsedQuery.normalized && zoneNameNorm.includes(parsedQuery.normalized)) {
    return { score: 90, kind: 'substring' };
  }

  // Es. refuso su "zona" come "zna 8"
  if (parsedQuery.rawTokens.length === 2 && zoneTokens.length >= 2) {
    const [qFirst, qSecond] = parsedQuery.rawTokens;
    const zCode = zoneTokens.slice(1).join('');
    if (qSecond === zCode && damerauLevenshtein(qFirst, 'zona') <= 1) {
      return { score: 84, kind: 'fuzzy' };
    }
  }

  return null;
}

/**
 * Analizza la stringa inserita dall'utente una sola volta per tutte le zone.
 */
export function parseSearchQuery(rawQuery) {
  const raw = String(rawQuery || '').trim();
  const normalized = normalizeText(raw);
  const rawTokens = tokenize(raw);
  const prefixTokens = rawTokens.filter((t) => ODONYM_PREFIXES.has(t));
  const nonPrefixTokens = rawTokens.filter((t) => !ODONYM_PREFIXES.has(t) && !CONNECTOR_WORDS.has(t));
  const coreTokens = nonPrefixTokens.length > 0 ? nonPrefixTokens : rawTokens;
  const codes = extractAlphaNumCodes(raw, { isQuery: true });
  const zoneCode = extractZoneCode(raw);
  const coreCompact = coreTokens.join('');
  const fullCompact = compactAlnum(raw);

  // Determina se la query è composta solo da (eventuale prefisso stradale +) codice alfanumerico
  // (es. "f16", "via b 12", "b/5", "a 10", "e 5" — senza scartare le lettere "a"/"e" che a Raffadali sono nomi di vie!)
  const nonOdonymCompact = rawTokens.filter((t) => !ODONYM_PREFIXES.has(t)).join('');
  const isCodeOnlyQuery =
    codes.length === 1 &&
    (coreCompact === codes[0].key || nonOdonymCompact === codes[0].key);

  return {
    raw,
    normalized,
    rawTokens,
    prefixTokens,
    coreTokens,
    codes,
    zoneCode,
    coreCompact,
    fullCompact,
    isCodeOnlyQuery
  };
}

/**
 * Esegue la ricerca completa su tutte le zone indicizzate.
 *
 * Restituisce:
 * - results: array ordinato per punteggio di { zone, score, matchKind, matchedByZone, matchedStreets }
 * - suggestions: top suggerimenti di vie/zone cliccabili da proporre sotto la barra di ricerca
 * - hasOnlyFuzzy: true se non ci sono corrispondenze esatte/forti ma solo proposte simili
 */
export function searchZones(searchIndex, rawQuery, { maxSuggestions = 6 } = {}) {
  const parsedQuery = parseSearchQuery(rawQuery);
  if (!parsedQuery.normalized) {
    return {
      query: parsedQuery,
      results: searchIndex.map((item) => ({
        zone: item.zone,
        score: 0,
        matchKind: 'all',
        matchedByZone: false,
        matchedStreets: []
      })),
      suggestions: [],
      hasOnlyFuzzy: false
    };
  }

  const results = [];
  const rawSuggestions = [];

  for (const indexedZone of searchIndex) {
    const zoneMatch = scoreZoneIdentity(indexedZone, parsedQuery);
    const matchedStreets = [];

    for (const entry of indexedZone.streetEntries) {
      const streetMatch = scoreStreetEntry(entry, parsedQuery);
      if (streetMatch) {
        matchedStreets.push({
          label: entry.label,
          score: streetMatch.score,
          kind: streetMatch.kind,
          note: streetMatch.note,
          matchedTerms: streetMatch.matchedTerms
        });
      }
    }

    matchedStreets.sort((a, b) => b.score - a.score);

    const bestStreet = matchedStreets[0] || null;
    const bestScore = Math.max(zoneMatch ? zoneMatch.score : 0, bestStreet ? bestStreet.score : 0);

    if (bestScore > 0) {
      let matchKind = 'exact';
      if (zoneMatch && (!bestStreet || zoneMatch.score >= bestStreet.score)) {
        matchKind = zoneMatch.kind;
      } else if (bestStreet) {
        matchKind = bestStreet.kind;
      }

      results.push({
        zone: indexedZone.zone,
        score: bestScore,
        matchKind,
        matchedByZone: Boolean(zoneMatch),
        matchedStreets
      });

      // Aggiunge le migliori vie trovate come proposte cliccabili
      for (const st of matchedStreets.slice(0, 2)) {
        rawSuggestions.push({
          type: 'street',
          label: st.label,
          zoneId: indexedZone.zone.id,
          zoneName: indexedZone.zone.name,
          score: st.score,
          kind: st.kind,
          note: st.note
        });
      }

      if (zoneMatch && matchedStreets.length === 0) {
        rawSuggestions.push({
          type: 'zone',
          label: indexedZone.zone.name,
          zoneId: indexedZone.zone.id,
          zoneName: indexedZone.zone.name,
          score: zoneMatch.score,
          kind: zoneMatch.kind,
          note: null
        });
      }
    }
  }

  // Ordina risultati per punteggio decrescente (a parità di punteggio mantiene l'ordine naturale del foglio)
  results.sort((a, b) => b.score - a.score);

  // Se ci sono match molto forti (exact/range >= 92), filtra eventuali suggerimenti fuzzy troppo deboli (< 70)
  const topScore = results.length > 0 ? results[0].score : 0;
  const filteredResults =
    topScore >= 92
      ? results.filter((r) => r.score >= 72 || r.matchKind === 'exact' || r.matchKind === 'range')
      : results;

  rawSuggestions.sort((a, b) => b.score - a.score);
  const filteredSuggestions = (topScore >= 92
    ? rawSuggestions.filter((s) => s.score >= 72 || s.kind === 'exact' || s.kind === 'range')
    : rawSuggestions
  ).slice(0, maxSuggestions);

  const hasStrongMatch = filteredResults.some(
    (r) => r.matchKind === 'exact' || r.matchKind === 'prefix' || r.matchKind === 'substring' || r.matchKind === 'range'
  );

  return {
    query: parsedQuery,
    results: filteredResults,
    suggestions: filteredSuggestions,
    hasOnlyFuzzy: filteredResults.length > 0 && !hasStrongMatch
  };
}
