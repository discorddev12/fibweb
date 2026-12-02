import { z } from 'zod';
import type { Tables } from '@/integrations/supabase/types';
export { ADMIN_USERNAME, TASK_TARGETS, TASK_TIMEZONE, taskWeek, weekEnd, emptyDuties, meetsTargets, performanceFlag, normalizeUsername, usernameEmail, validUsername } from '../../supabase/functions/_shared/task-logs.js';

export type TaskLog = Tables<'task_logs'>;
export type TaskProfile = Tables<'profiles'>;
export type Duties = Pick<TaskLog, 'events' | 'hours' | 'trainings' | 'officer_reports' | 'mass_patrols' | 'promotions' | 'other_duties'>;
const count = z.number().int().min(0).max(1000000);
export const dutiesSchema = z.object({
  events: count, hours: z.number().finite().min(0).max(999999.99), trainings: count,
  officer_reports: count, mass_patrols: count, promotions: z.boolean(), other_duties: z.string().max(10000),
});
export function periodLabel(start: string) {
  const format = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const end = new Date(`${start}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + 7);
  return `${format(start)} – ${format(end.toISOString().slice(0, 10))}`;
}