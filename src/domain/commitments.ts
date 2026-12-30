import { findDates, isoDate } from './dates';
import type { Commitment, Item } from './types';

/** Promises recorded in the register's Notes column. The year follows the request date. */
export function noteCommitments(item: Item): Commitment[] {
  if (!item.notes || !/promis/i.test(item.notes)) return [];
  const base = item.requested ?? item.due;
  // Only dates from the word "promised" onward, in that sentence.
  const promised = item.notes.split(/(?<=[.!?])\s+(?=[A-Z])/).flatMap((s) => (/promis/i.test(s) ? [s.slice(s.search(/promis/i))] : []));
  return promised.flatMap((s) => findDates(s)).flatMap((d) => {
    const year = d.year ?? (base ? +base.slice(0, 4) + (d.month < +base.slice(5, 7) ? 1 : 0) : null);
    const date = year ? isoDate(year, d.month, d.day) : null;
    return date ? [{ itemId: item.id, date, expression: d.match, quote: item.notes!, kind: 'confirmed' as const, source: 'note' as const }] : [];
  });
}
