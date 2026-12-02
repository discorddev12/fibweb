export const TASK_TARGETS = Object.freeze({ events: 1, hours: 4.5, trainings: 2 });
export const ADMIN_USERNAME = 'exorcist.aaron';
export const TASK_TIMEZONE = 'Europe/Berlin';

export function normalizeUsername(value) {
  return String(value).trim().toLowerCase();
}

export function validUsername(value) {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value);
}

export function usernameEmail(value) {
  const username = normalizeUsername(value);
  if (!validUsername(username)) throw new Error('Use 3–32 letters, numbers, dots, underscores or hyphens.');
  return `${username}@tasklogs.fib.local`;
}

export function taskWeek(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TASK_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = (name) => parts.find(item => item.type === name)?.value;
  const day = new Date(`${part('year')}-${part('month')}-${part('day')}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 2) % 7);
  return day.toISOString().slice(0, 10);
}

export function weekEnd(start) {
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}

export function emptyDuties() {
  return { events: 0, hours: 0, trainings: 0, officer_reports: 0, mass_patrols: 0, promotions: false, other_duties: '' };
}

export function meetsTargets(log) {
  return log.events >= TASK_TARGETS.events && log.hours >= TASK_TARGETS.hours && log.trainings >= TASK_TARGETS.trainings;
}
// Performance flag: 'below' misses any target, 'standout' meets every target
// and averages at least 150% across them, otherwise 'met'.
export function performanceFlag(log) {
  if (!meetsTargets(log)) return 'below';
  const ratio = (log.events / TASK_TARGETS.events + log.hours / TASK_TARGETS.hours + log.trainings / TASK_TARGETS.trainings) / 3;
  return ratio >= 1.5 ? 'standout' : 'met';
}
