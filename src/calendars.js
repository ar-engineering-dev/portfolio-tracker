// Rule-based exchange holidays: generated for any year, offline, no annual
// data edit. Venue hours/overrides stay in data/exchange-calendars.json;
// extraordinary closures can still be added there as extraHolidays.
// Rules are approximations of official calendars — verify before trading.

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const addDays = (d, n) => new Date(d.getTime() + n * DAY);

function nthWeekday(year, month, weekday, n) { // weekday: 0=Sun
  const first = utc(year, month, 1);
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return addDays(first, offset + (n - 1) * 7);
}
function lastWeekday(year, month, weekday) {
  const last = utc(year, month + 1, 0);
  return addDays(last, -((last.getUTCDay() - weekday + 7) % 7));
}
/** Gregorian Easter Sunday (Anonymous computus). */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}
const observedUS = (d) => // Sat -> Fri before, Sun -> Mon after
  d.getUTCDay() === 6 ? addDays(d, -1) : d.getUTCDay() === 0 ? addDays(d, 1) : d;

export function usHolidays(year) {
  const easter = easterSunday(year);
  const dates = [
    observedUS(utc(year, 1, 1)),
    nthWeekday(year, 1, 1, 3),          // MLK Day
    nthWeekday(year, 2, 1, 3),          // Presidents Day
    addDays(easter, -2),                // Good Friday
    lastWeekday(year, 5, 1),            // Memorial Day
    observedUS(utc(year, 6, 19)),       // Juneteenth
    observedUS(utc(year, 7, 4)),        // Independence Day
    nthWeekday(year, 9, 1, 1),          // Labor Day
    nthWeekday(year, 11, 4, 4),         // Thanksgiving
    observedUS(utc(year, 12, 25)),      // Christmas
  ];
  // Jan 1 next year on Saturday is observed Fri Dec 31 (full closure is
  // exchange-specific; NYSE treats it as early close — see usEarlyCloses).
  return new Set(dates.map(iso));
}
export function usEarlyCloses(year) {
  const out = {};
  const dayAfterThanksgiving = addDays(nthWeekday(year, 11, 4, 4), 1);
  out[iso(dayAfterThanksgiving)] = "13:00";
  const christmasEve = utc(year, 12, 24);
  if (![0, 6].includes(christmasEve.getUTCDay()) && !usHolidays(year).has(iso(christmasEve))) {
    out[iso(christmasEve)] = "13:00";
  }
  if (utc(year + 1, 1, 1).getUTCDay() === 6) out[`${year}-12-31`] = "13:00";
  const jul3 = utc(year, 7, 3);
  if ([2, 3, 4, 5].includes(jul3.getUTCDay())) out[iso(jul3)] = "13:00";
  return out;
}

export function deHolidays(year, { labourDay = true } = {}) {
  const easter = easterSunday(year);
  const dates = [
    utc(year, 1, 1), addDays(easter, -2), addDays(easter, 1),
    ...(labourDay ? [utc(year, 5, 1)] : []),
    utc(year, 12, 24), utc(year, 12, 25), utc(year, 12, 26), utc(year, 12, 31),
  ];
  return new Set(dates.map(iso));
}
export function deEarlyCloses(year) {
  const dec30 = utc(year, 12, 30);
  return [0, 6].includes(dec30.getUTCDay()) ? {} : { [iso(dec30)]: "14:00" };
}

// Japanese national holidays (TSE also closes Jan 2-3 and Dec 31).
const equinoxDay = (year, base) =>
  Math.floor(base + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));
export function jpHolidays(year) {
  const dates = [
    utc(year, 1, 1), utc(year, 1, 2), utc(year, 1, 3),
    nthWeekday(year, 1, 1, 2),          // Coming of Age
    utc(year, 2, 11), utc(year, 2, 23),
    utc(year, 3, equinoxDay(year, 20.8431)),
    utc(year, 4, 29), utc(year, 5, 3), utc(year, 5, 4), utc(year, 5, 5),
    nthWeekday(year, 7, 1, 3),          // Marine Day
    utc(year, 8, 11),
    nthWeekday(year, 9, 1, 3),          // Respect for the Aged
    utc(year, 9, equinoxDay(year, 23.2488)),
    nthWeekday(year, 10, 1, 2),         // Sports Day
    utc(year, 11, 3), utc(year, 11, 23), utc(year, 12, 31),
  ];
  const set = new Set(dates.map(iso));
  // Substitute holiday: Sunday holiday moves to next non-holiday weekday.
  for (const d of [...dates]) {
    if (d.getUTCDay() === 0) {
      let sub = addDays(d, 1);
      while (set.has(iso(sub)) || sub.getUTCDay() === 0) sub = addDays(sub, 1);
      set.add(iso(sub));
    }
  }
  // Citizen's holiday: weekday sandwiched between two holidays.
  for (let d = utc(year, 1, 1); d.getUTCFullYear() === year; d = addDays(d, 1)) {
    if (![0, 6].includes(d.getUTCDay()) && !set.has(iso(d)) &&
        set.has(iso(addDays(d, -1))) && set.has(iso(addDays(d, 1)))) {
      set.add(iso(d));
    }
  }
  return set;
}

const RULES = {
  US: { holidays: usHolidays, earlyCloses: usEarlyCloses },
  DE: { holidays: (y) => deHolidays(y), earlyCloses: deEarlyCloses },
  DE_NO_LABOUR: { holidays: (y) => deHolidays(y, { labourDay: false }), earlyCloses: deEarlyCloses },
  JP: { holidays: jpHolidays, earlyCloses: () => ({}) },
};

/** Holidays + early closes for a venue in a year: rules merged with JSON overrides. */
export function venueCalendar(venue, year) {
  const rule = RULES[venue?.ruleSet];
  const holidays = new Set(rule ? rule.holidays(year) : []);
  for (const d of venue?.holidays || []) if (d.startsWith(`${year}-`)) holidays.add(d);
  for (const d of venue?.extraHolidays || []) holidays.add(d);
  const earlyCloses = { ...(rule ? rule.earlyCloses(year) : {}), ...(venue?.earlyCloses || {}) };
  return { holidays, earlyCloses };
}
