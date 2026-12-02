import { describe, expect, it } from 'vitest';
import { TASK_TARGETS, taskWeek, weekEnd, emptyDuties, meetsTargets, performanceFlag, usernameEmail } from '../../supabase/functions/_shared/task-logs.js';
import { dutiesSchema } from '../lib/task-logs';

describe('Task Log requirements', () => {
  it('requires one event', () => { expect(TASK_TARGETS.events).toBe(1); expect(meetsTargets({ events: 0, hours: 4.5, trainings: 2 })).toBe(false); expect(meetsTargets({ events: 1, hours: 4.5, trainings: 2 })).toBe(true); });
  it('requires 4.5 hours', () => { expect(TASK_TARGETS.hours).toBe(4.5); expect(meetsTargets({ events: 1, hours: 4.49, trainings: 2 })).toBe(false); });
  it('requires two trainings', () => { expect(TASK_TARGETS.trainings).toBe(2); expect(meetsTargets({ events: 1, hours: 4.5, trainings: 1 })).toBe(false); });
  it('starts a fresh period at Friday midnight Central European time', () => { expect(taskWeek(new Date('2026-12-03T22:59:59Z'))).toBe('2026-11-27'); expect(taskWeek(new Date('2026-12-03T23:00:00Z'))).toBe('2026-12-04'); expect(weekEnd('2026-11-27')).toBe('2026-12-04'); });
  it('respects Central European summer time', () => { expect(taskWeek(new Date('2027-07-01T21:59:59Z'))).toBe('2027-06-25'); expect(taskWeek(new Date('2027-07-01T22:00:00Z'))).toBe('2027-07-02'); });
  it('creates zeroed duties without modifying an old log', () => { const old = { ...emptyDuties(), events: 3, hours: 7, trainings: 4, other_duties: 'Patrol completed' }; const fresh = emptyDuties(); expect(fresh).toEqual({ events: 0, hours: 0, trainings: 0, officer_reports: 0, mass_patrols: 0, promotions: false, other_duties: '' }); expect(old.hours).toBe(7); expect(old.other_duties).toBe('Patrol completed'); });
  it('normalizes username credentials without exposing a real email', () => { expect(usernameEmail(' Exorcist.Aaron ')).toBe('exorcist.aaron@tasklogs.fib.local'); expect(() => usernameEmail('bad@name')).toThrow(); });
  it('accepts hours above target but rejects negative duty counts', () => { expect(dutiesSchema.safeParse({ ...emptyDuties(), hours: 6.5 }).success).toBe(true); expect(dutiesSchema.safeParse({ ...emptyDuties(), events: -1 }).success).toBe(false); });
  it('flags members below target', () => { expect(performanceFlag({ events: 0, hours: 20, trainings: 9 })).toBe('below'); });
  it('flags exact target as met', () => { expect(performanceFlag({ events: 1, hours: 4.5, trainings: 2 })).toBe('met'); });
  it('flags well above target as standout', () => { expect(performanceFlag({ events: 2, hours: 6.75, trainings: 3 })).toBe('standout'); expect(performanceFlag({ events: 1, hours: 5, trainings: 2 })).toBe('met'); });
});
