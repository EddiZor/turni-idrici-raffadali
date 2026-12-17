/**
 * Turni Idrici Raffadali — Dati Demo Realistici
 *
 * Utilizzati automaticamente quando CONFIG.APPS_SCRIPT_URL non è ancora configurato
 * e CONFIG.DEMO_MODE_IF_UNCONFIGURED è true.
 * Le date vengono generate attorno alla data odierna nel formato esatto del foglio
 * Google ufficiale (es. "giovedì 17 dicembre"), così la modalità demo mostra sempre
 * turni passati, odierni e futuri coerenti.
 */

const ITALIAN_DAYS = [
  'domenica',
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato'
];

const ITALIAN_MONTHS = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre'
];

/**
 * Genera 15 etichette data consecutive (da 4 giorni fa a +10 giorni) nel formato
 * della scheda SETTIMANALE, così da testare lo scorrimento orizzontale verso
 * giorni passati e futuri (con oggi all'indice 4, allineato nella 3ª colonna visibile).
 *
 * @returns {string[]}
 */
function generateDemoWeekDates() {
  const dates = [];
  const base = new Date();
  base.setHours(12, 0, 0, 0);

  for (let offset = -4; offset <= 10; offset++) {
    const d = new Date(base);
    d.setDate(base.getDate() + offset);
    const label = `${ITALIAN_DAYS[d.getDay()]} ${d.getDate()} ${ITALIAN_MONTHS[d.getMonth()]}`;
    dates.push(label);
  }

  return dates;
}

/**
 * Crea un oggetto turno nel formato identico a quello restituito da backend/Code.gs.
 */
function makeTimeShift(date, rawValue, timeFormatted) {
  return {
    date,
    rawValue,
    timeFormatted,
    type: 'time'
  };
}

function makeNoticeShift(date, rawValue) {
  return {
    date,
    rawValue,
    timeFormatted: null,
    type: 'notice'
  };
}

/**
 * Restituisce un payload JSON identico a quello prodotto da backend/Code.gs (doGet).
 * Contiene 14 zone realistiche di Raffadali, incluse ZONA 8, ZONA 11A–11D,
 * esempi di avvisi/rinvii e una zona senza turni in settimana.
 */
export function getMockScheduleData() {
  const dates = generateDemoWeekDates();

  // Indici date: 0..3 = passati (-4..-1), 4 = OGGI, 5..14 = futuri (+1..+10)
  const zones = [
    {
      id: 'ZONA_1',
      tagKey: 'zone_ZONA_1',
      name: 'ZONA 1',
      streets: 'Corso Umberto (tratto alto), Piazza Progresso, Via Roma, Via Garibaldi, Via Cavour, Cortile San Giuseppe',
      shifts: [
        makeTimeShift(dates[2], '8.00.00', '08:00'),
        makeTimeShift(dates[5], '8.00.00', '08:00'),
        makeTimeShift(dates[8], '8.00.00', '08:00'),
        makeTimeShift(dates[11], '8.00.00', '08:00')
      ]
    },
    {
      id: 'ZONA_2',
      tagKey: 'zone_ZONA_2',
      name: 'ZONA 2',
      streets: 'Via Nazionale (parte nord), Via Porta Palermo, Via Matteotti, Via Mazzini, Via Gramsci, Via Crispi',
      shifts: [
        makeTimeShift(dates[0], '8.30.00', '08:30'),
        makeTimeShift(dates[3], '8.30.00', '08:30'),
        makeTimeShift(dates[6], '8.30.00', '08:30'),
        makeTimeShift(dates[10], '8.30.00', '08:30')
      ]
    },
    {
      id: 'ZONA_3',
      tagKey: 'zone_ZONA_3',
      name: 'ZONA 3',
      streets: 'Via Porta Agrigento, Via Fiume, Via Piave, Via Cesare Battisti, Via Dante Alighieri, Largo Rosario',
      shifts: [
        makeTimeShift(dates[1], '7.30.00', '07:30'),
        makeTimeShift(dates[4], '7.30.00', '07:30'),
        makeTimeShift(dates[7], '7.30.00', '07:30'),
        makeTimeShift(dates[11], '7.30.00', '07:30')
      ]
    },
    {
      id: 'ZONA_4',
      tagKey: 'zone_ZONA_4',
      name: 'ZONA 4',
      streets: 'Via Marconi, Via Salemi, Via Santa Elisabetta, Via San Vito, Traversa San Vito, Vicolo Cappuccini',
      shifts: [
        makeTimeShift(dates[2], '14.00.00', '14:00'),
        makeNoticeShift(dates[5], 'Rinviato per guasto condotta'),
        makeTimeShift(dates[7], '14.30.00', '14:30'),
        makeTimeShift(dates[11], '14.00.00', '14:00')
      ]
    },
    {
      id: 'ZONA_5',
      tagKey: 'zone_ZONA_5',
      name: 'ZONA 5',
      streets: 'Via Papa Giovanni XXIII, Via Aldo Moro, Via Enrico Berlinguer, Via Sandro Pertini, Piazza Europa',
      shifts: [
        makeTimeShift(dates[0], '14.00.00', '14:00'),
        makeTimeShift(dates[3], '14.00.00', '14:00'),
        makeTimeShift(dates[6], '14.00.00', '14:00'),
        makeTimeShift(dates[9], '14.00.00', '14:00')
      ]
    },
    {
      id: 'ZONA_6',
      tagKey: 'zone_ZONA_6',
      name: 'ZONA 6',
      streets: 'Via Leonardo Sciascia, Via Luigi Pirandello, Via Giovanni Verga, Via Quasimodo, Via Ungaretti',
      shifts: [
        makeTimeShift(dates[1], '13.30.00', '13:30'),
        makeTimeShift(dates[4], '13.30.00', '13:30'),
        makeTimeShift(dates[8], '13.30.00', '13:30'),
        makeTimeShift(dates[12], '13.30.00', '13:30')
      ]
    },
    {
      id: 'ZONA_7',
      tagKey: 'zone_ZONA_7',
      name: 'ZONA 7',
      streets: 'Via Madonna degli Infermi, Via Cappuccini, Via Calvario, Via San Domenico, Via Crocifisso',
      shifts: [
        makeTimeShift(dates[2], '9.00.00', '09:00'),
        makeTimeShift(dates[5], '9.00.00', '09:00'),
        makeTimeShift(dates[9], '9.00.00', '09:00'),
        makeTimeShift(dates[13], '9.00.00', '09:00')
      ]
    },
    {
      id: 'ZONA_8',
      tagKey: 'zone_ZONA_8',
      name: 'ZONA 8',
      streets: 'Tratto compreso tra Via B/1 a Via B/9, Via B/12, Via Lenin, Via Curiel, Via Don Minzoni, Via Alcide De Gasperi, Via Nenni',
      shifts: [
        makeTimeShift(dates[0], '8.00.00', '08:00'),
        makeTimeShift(dates[3], '8.00.00', '08:00'),
        makeTimeShift(dates[5], '8.00.00', '08:00'),
        makeTimeShift(dates[8], '8.00.00', '08:00'),
        makeTimeShift(dates[12], '8.00.00', '08:00')
      ]
    },
    {
      id: 'ZONA_9',
      tagKey: 'zone_ZONA_9',
      name: 'ZONA 9',
      streets: 'Via F/16, Via Agrigento, Via Sicilia, Via Catania, Via Messina, Via Trapani, Via Siracusa, Via Enna',
      shifts: [
        makeTimeShift(dates[1], '15.00.00', '15:00'),
        makeTimeShift(dates[4], '15.00.00', '15:00'),
        makeTimeShift(dates[7], '15.00.00', '15:00'),
        makeTimeShift(dates[11], '15.00.00', '15:00')
      ]
    },
    {
      id: 'ZONA_10',
      tagKey: 'zone_ZONA_10',
      name: 'ZONA 10',
      streets: 'Via dello Sport, Via Stadio, Via delle Ginestre, Via degli Ulivi, Via dei Mandorli, Contrada Piana',
      shifts: [
        makeTimeShift(dates[3], '15.30.00', '15:30'),
        makeTimeShift(dates[6], '15.30.00', '15:30'),
        makeTimeShift(dates[9], '15.30.00', '15:30'),
        makeTimeShift(dates[13], '15.30.00', '15:30')
      ]
    },
    {
      id: 'ZONA_11A',
      tagKey: 'zone_ZONA_11A',
      name: 'ZONA 11A',
      streets: 'Contrada Buagimi (lato est), Via Buagimi, Strada Vicinale Santa Lucia, Case sparse zona alta',
      shifts: [
        makeTimeShift(dates[1], '8.00.00', '08:00'),
        makeTimeShift(dates[4], '8.00.00', '08:00'),
        makeTimeShift(dates[7], '8.00.00', '08:00'),
        makeTimeShift(dates[10], '8.00.00', '08:00')
      ]
    },
    {
      id: 'ZONA_11B',
      tagKey: 'zone_ZONA_11B',
      name: 'ZONA 11B',
      streets: 'Contrada Modaccamo, Via Modaccamo, Strada Provinciale 17 (tratto Raffadali-Joppolo), Traversa A',
      shifts: [
        makeTimeShift(dates[1], '9.30.00', '09:30'),
        makeNoticeShift(dates[4], 'Rinviato per manutenzione serbatoio'),
        makeTimeShift(dates[6], '9.30.00', '09:30'),
        makeTimeShift(dates[10], '9.30.00', '09:30')
      ]
    },
    {
      id: 'ZONA_11C',
      tagKey: 'zone_ZONA_11C',
      name: 'ZONA 11C',
      streets: 'Contrada Guastanella, Via Monte Guastanella, Strada Vicinale San Nicola, Traversa B',
      shifts: [
        makeTimeShift(dates[2], '14.00.00', '14:00'),
        makeTimeShift(dates[5], '14.00.00', '14:00'),
        makeTimeShift(dates[8], '14.00.00', '14:00'),
        makeTimeShift(dates[12], '14.00.00', '14:00')
      ]
    },
    {
      id: 'ZONA_11D',
      tagKey: 'zone_ZONA_11D',
      name: 'ZONA 11D',
      streets: 'Contrada Butermini, Strada Vicinale Butermini, Contrada Sant’Anna (zona rurale)',
      shifts: []
    },
    {
      id: 'ZONA_12',
      tagKey: 'zone_ZONA_12',
      name: 'ZONA 12',
      streets: 'Via Cattolica Eraclea, Via Montallegro, Via Siculiana, Via Realmonte, Zona Artigianale',
      shifts: [
        makeTimeShift(dates[2], '16.00.00', '16:00'),
        makeTimeShift(dates[6], '16.00.00', '16:00'),
        makeTimeShift(dates[10], '16.00.00', '16:00'),
        makeTimeShift(dates[14], '16.00.00', '16:00')
      ]
    }
  ];

  return {
    updatedAt: new Date().toISOString(),
    sheetName: 'SETTIMANALE (Demo)',
    isDemo: true,
    dates,
    zones
  };
}
