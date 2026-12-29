// A period chosen on screen arrives as two calendar days in the person's own time (2026-12-01 .. 2026-12-29, both
// inclusive) plus their offset from UTC. Here it becomes the two moments the database compares against.
import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const tzOffset = z.string().regex(/^[+-]\d{2}:\d{2}$/).catch('+00:00');
export const periodFields = { tz: z.string().optional() };

// [start, end): start of the first day, start of the day after the last one. Either side may be open (null).
export const moments = (from, to, tz) => {
  const off = tzOffset.parse(tz);
  const at = (d, plus = 0) => {
    if (!isDay(d)) return null;
    const t = new Date(`${d}T00:00:00${off}`);
    if (Number.isNaN(t.getTime())) return null;
    t.setUTCDate(t.getUTCDate() + plus);
    return t.toISOString();
  };
  return [at(from), at(to, 1)];
};

// Today's calendar day where the person is.
export const todayAt = (tz) => {
  const off = tzOffset.parse(tz);
  const mins = (off[0] === '-' ? -1 : 1) * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4, 6)));
  return new Date(Date.now() + mins * 60000).toISOString().slice(0, 10);
};
// A real calendar day: the right shape, and a date that exists (2026-13-45 is neither).
export const isDay = (d) => { if (!day.safeParse(d).success) return false; const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; };
export const addDays = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
