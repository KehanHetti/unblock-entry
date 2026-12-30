export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (iso: string) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
export const shortDate = (iso: string) => `${MONTHS[+iso.slice(5, 7) - 1].slice(0, 3)} ${+iso.slice(8, 10)}`;
export function isoDate(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

/** Calendar dates written in prose ("Dec 11", "7 December 2026", "2027-01-06"). Year is null when not written. */
export function findDates(text: string): { match: string; month: number; day: number; year: number | null }[] {
  const month = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
  const re = new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}(?![a-z])(?:,?\\s+(\\d{4}))?|\\b(\\d{4})-(\\d{2})-(\\d{2})\\b|\\b(\\d{1,2})/(\\d{1,2})/(\\d{4})\\b`, 'gi');
  const num = (name: string) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(name.slice(0, 3).toLowerCase())) + 1;
  return [...text.matchAll(re)].flatMap((m) => {
    if (m[1]) return { match: m[0], month: num(m[1]), day: +m[2], year: m[3] ? +m[3] : null };
    if (m[4]) return { match: m[0], month: num(m[5]), day: +m[4], year: m[6] ? +m[6] : null };
    if (m[7]) return { match: m[0], month: +m[8], day: +m[9], year: +m[7] };
    // 19/03/2027 can only be read one way. 03/04/2027 could be either, so it is left for a person.
    const [a, b] = [+m[10], +m[11]];
    if ((a > 12 && b > 12) || (a <= 12 && b <= 12 && a !== b)) return [];
    return { match: m[0], month: a > 12 ? b : a, day: a > 12 ? a : b, year: +m[12] };
  });
}
