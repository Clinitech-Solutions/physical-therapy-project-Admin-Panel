import { describe, expect, it } from 'vitest';
import { clinicInstant, suggestedClinicStart } from './clinic-booking-time';

describe('Suggested Cairo booking start', () => {
  it.each(['2026-12-19T10:53:00Z','2026-07-10T09:53:00Z','2026-12-19T10:00:00Z','2026-12-19T10:00:01Z'])(
    'leaves at least 15 minutes and rounds to a quarter-hour for %s', value => {
      const now = Date.parse(value), suggested = suggestedClinicStart(now);
      const lead = clinicInstant(suggested).getTime() - now;
      expect(lead).toBeGreaterThanOrEqual(15 * 60_000);
      expect(lead).toBeLessThan(30 * 60_000);
      expect(suggested.getMinutes() % 15).toBe(0);
      expect(suggested.getSeconds()).toBe(0);
    }
  );
  it('carries a late-night suggestion into the next clinic day and year', () => {
    const suggestion = suggestedClinicStart(Date.parse('2026-12-31T21:53:00Z'));
    expect([suggestion.getFullYear(),suggestion.getMonth(),suggestion.getDate(),suggestion.getHours(),suggestion.getMinutes()]).toEqual([2027,0,1,0,15]);
    expect(clinicInstant(suggestion).toISOString()).toBe('2026-12-31T22:15:00.000Z');
  });
});
