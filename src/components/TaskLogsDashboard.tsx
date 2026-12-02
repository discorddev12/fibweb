import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Archive, ClipboardList, Users, CheckCheck, Search, RefreshCw, Flag, Star, Lock, Download } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import TaskLogForm from './TaskLogForm';
import TaskLogAdminReview from './TaskLogAdminReview';
import TaskLogAccounts from './TaskLogAccounts';
import { TaskProfile, TaskLog, Duties, emptyDuties, taskWeek, weekEnd, periodLabel, meetsTargets, performanceFlag } from '@/lib/task-logs';

const FLAG_STYLE = { below: 'border-destructive/60 bg-destructive/10 text-destructive', met: 'border-border bg-muted text-muted-foreground', standout: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-400' } as const;
const FLAG_TEXT = { below: 'Below requirement', met: 'Requirement met', standout: 'Promotion candidate' } as const;
function FlagBadge({ log }: { log?: Pick<TaskLog, 'events' | 'hours' | 'trainings'> | null }) {
  if (!log) return <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${FLAG_STYLE.below}`}><Flag className="h-3 w-3" />Not submitted</span>;
  const flag = performanceFlag(log);
  return <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${FLAG_STYLE[flag]}`}>{flag === 'standout' ? <Star className="h-3 w-3" /> : flag === 'below' ? <Flag className="h-3 w-3" /> : <CheckCheck className="h-3 w-3" />}{FLAG_TEXT[flag]}</span>;
}
function lockCountdown(week: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' }).formatToParts(new Date());
  const offset = parts.find(p => p.type === 'timeZoneName')?.value.replace('GMT', '') || '+1';
  const end = new Date(`${weekEnd(week)}T00:00:00${offset.length <= 3 ? `${offset[0]}0${offset.slice(1)}:00` : offset}`).getTime();
  const ms = Math.max(0, end - Date.now()); const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000), m = Math.floor(ms % 3600000 / 60000);
  return `${d}d ${h}h ${m}m`;
}

export default function TaskLogsDashboard({ profile, admin }: { profile: TaskProfile; admin: boolean }) {
  const [logs, setLogs] = useState<TaskLog[]>([]);
  const [profiles, setProfiles] = useState<TaskProfile[]>([profile]);
  const [week, setWeek] = useState(taskWeek());
  const [tab, setTab] = useState('weekly');
  const [search, setSearch] = useState('');
  const [includeRemoved, setIncludeRemoved] = useState(false);
  const [selected, setSelected] = useState<{ userId: string; period: string } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [flagFilter, setFlagFilter] = useState<'all' | 'below' | 'met' | 'standout' | 'missing'>('all');
  const [bulkBusy, setBulkBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      const { data: current, error: periodError } = await supabase.rpc('task_log_week');
      if (periodError) throw periodError;
      setWeek(current);
      const all: TaskLog[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error: failure } = await supabase.from('task_logs').select('*').order('week_start', { ascending: false }).order('id').range(offset, offset + 499);
        if (failure) throw failure;
        all.push(...data);
        if (data.length < 500) break;
      }
      setLogs(all);
      if (admin) {
        const allProfiles: TaskProfile[] = [];
        for (let offset = 0; ; offset += 500) {
          const { data, error: failure } = await supabase.from('profiles').select('*').order('username').range(offset, offset + 499);
          if (failure) throw failure;
          allProfiles.push(...data);
          if (data.length < 500) break;
        }
        setProfiles(allProfiles);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to load task logs.'); } finally { setLoading(false); }
  }, [admin]);
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 60000); return () => window.clearInterval(timer); }, [load]);
  const activeLogs = logs.filter(log => log.week_start === week && !log.removed_at);
  const approved = profiles.filter(member => member.status === 'approved');
  const currentSelection = selected || (!admin && tab === 'weekly' ? { userId: profile.id, period: week } : null);
  const selectedLog = currentSelection ? logs.find(log => log.user_id === currentSelection.userId && log.week_start === currentSelection.period) : undefined;
  const selectedProfile = profiles.find(member => member.id === currentSelection?.userId);
  const weekLog = (id: string) => logs.find(item => item.user_id === id && item.week_start === week && !item.removed_at);
  const flagOf = (id: string) => { const l = weekLog(id); return l ? performanceFlag(l) : 'missing'; };
  const rankOrder = { standout: 0, met: 1, below: 2, missing: 3 } as const;
  const weeklyMembers = approved.filter(member => member.username.includes(search.toLowerCase()) && (flagFilter === 'all' || flagOf(member.id) === flagFilter || (flagFilter === 'below' && flagOf(member.id) === 'missing'))).sort((a, b) => rankOrder[flagOf(a.id)] - rankOrder[flagOf(b.id)] || a.username.localeCompare(b.username));
  const history = (id: string) => { const past = logs.filter(l => l.user_id === id && !l.removed_at && l.week_start < week); return { weeks: past.length, met: past.filter(meetsTargets).length, standout: past.filter(l => performanceFlag(l) === 'standout').length }; };
  async function bulkReview() {
    const ids = activeLogs.filter(l => !l.reviewed).map(l => l.id); if (!ids.length) return;
    setBulkBusy(true); setError('');
    const { error: failure } = await supabase.from('task_logs').update({ reviewed: true }).in('id', ids);
    if (failure) setError(failure.message); setBulkBusy(false); await load();
  }
  function exportCsv() {
    const rows = [['username', 'period', 'events', 'hours', 'trainings', 'officer_reports', 'mass_patrols', 'promotions', 'flag', 'reviewed', 'removed', 'other_duties', 'admin_notes']];
    for (const l of logs) rows.push([profiles.find(p => p.id === l.user_id)?.username || l.user_id, l.week_start, l.events, l.hours, l.trainings, l.officer_reports, l.mass_patrols, l.promotions ? 'Y' : 'N', performanceFlag(l), l.reviewed ? 'Y' : 'N', l.removed_at ? 'Y' : 'N', l.other_duties, l.admin_notes].map(String));
    const csv = rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `task-logs-${week}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  const archived = logs.filter(log => (log.week_start < week || Boolean(log.removed_at)) && (includeRemoved || !log.removed_at) && (profiles.find(member => member.id === log.user_id)?.username || '').includes(search.toLowerCase()));
  async function save(duties: Duties) {
    if (!currentSelection) throw new Error('Select a member.');
    const request = selectedLog
      ? supabase.from('task_logs').update(duties).eq('id', selectedLog.id).select('id')
      : supabase.from('task_logs').insert({ ...duties, user_id: currentSelection.userId, week_start: currentSelection.period }).select('id');
    const { data, error: failure } = await request;
    if (failure) throw failure;
    if (!data?.length) throw new Error('This log could not be saved. Your access or weekly period may have changed.');
    await load();
  }
  async function review(changes: Partial<Pick<TaskLog, 'admin_notes' | 'reviewed' | 'removed_at'>>) {
    if (!selectedLog) return;
    const { data, error: failure } = await supabase.from('task_logs').update(changes).eq('id', selectedLog.id).select('id');
    if (failure) throw failure;
    if (!data?.length) throw new Error('Review update was not permitted.');
    await load();
  }
  const selectTab = (value: string) => { setTab(value); setSelected(null); setSearch(''); setFlagFilter('all'); };
  return <div className="space-y-7">
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-4"><div><p className="text-sm font-semibold">{periodLabel(week)}</p><p className="mt-1 text-xs text-muted-foreground">Friday 00:00 – Friday 00:00 · Central European time</p><p className="mt-2 flex items-center gap-1 text-xs text-primary"><Lock className="h-3 w-3" />Logs lock in {lockCountdown(week)} — edit any time until then</p></div><div className="flex gap-2">{admin && <><Button variant="outline" size="sm" disabled={bulkBusy || !activeLogs.some(l => !l.reviewed)} onClick={() => void bulkReview()}><CheckCheck />Mark all reviewed</Button><Button variant="outline" size="sm" onClick={exportCsv}><Download />Export CSV</Button></>}<Button variant="ghost" size="icon" aria-label="Refresh task logs" title="Refresh task logs" onClick={() => void load()}><RefreshCw /></Button></div></div>
    {admin && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {([['all', 'Members', approved.length, 'border-primary'], ['standout', 'Promotion candidates', approved.filter(m => flagOf(m.id) === 'standout').length, 'border-emerald-500'], ['met', 'Requirement met', approved.filter(m => flagOf(m.id) === 'met').length, 'border-primary'], ['below', 'Below / missing', approved.filter(m => ['below', 'missing'].includes(flagOf(m.id))).length, 'border-destructive'], ['missing', 'Not submitted', approved.filter(m => flagOf(m.id) === 'missing').length, 'border-destructive']] as const).map(([key, label, value, color]) => <button key={key} type="button" onClick={() => { setTab('weekly'); setSelected(null); setFlagFilter(key); }} className={`border-l-2 ${color} bg-card/40 p-3 text-left transition-colors hover:bg-card ${flagFilter === key && tab === 'weekly' ? 'ring-1 ring-primary' : ''}`}><p className="text-2xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{label}</p></button>)}
      <button type="button" onClick={() => selectTab('accounts')} className="border-l-2 border-amber-500 bg-card/40 p-3 text-left hover:bg-card"><p className="text-2xl font-semibold">{profiles.filter(member => member.status === 'pending').length}</p><p className="mt-1 text-xs text-muted-foreground">Pending accounts</p></button>
    </div>}
    <Tabs value={tab} onValueChange={selectTab}><TabsList className="h-auto flex-wrap"><TabsTrigger value="weekly"><ClipboardList className="mr-2 h-4 w-4" />This week</TabsTrigger><TabsTrigger value="archive"><Archive className="mr-2 h-4 w-4" />Archive</TabsTrigger>{admin && <TabsTrigger value="accounts"><Users className="mr-2 h-4 w-4" />Accounts</TabsTrigger>}</TabsList></Tabs>
    {error && <div role="alert" className="text-sm text-destructive">{error}<Button variant="link" onClick={() => void load()}>Retry</Button></div>}
    {loading ? <p role="status" className="py-8 text-muted-foreground">Loading task logs…</p> : tab === 'accounts' && admin ? <TaskLogAccounts profiles={profiles} ownerId={profile.id} onChange={load} /> : currentSelection ? <section className="space-y-6">
      {(admin || tab === 'archive') && <Button variant="ghost" onClick={() => setSelected(null)}><ArrowLeft />Back to logs</Button>}
      <header><p className="break-all text-sm text-primary">{selectedProfile?.username || profile.username}</p><h2 className="mt-2 text-2xl font-bold">TASK LOG</h2><p className="mt-2 text-sm text-muted-foreground">Date: {periodLabel(currentSelection.period)}</p><div className="mt-3"><FlagBadge log={selectedLog} /></div><p className="mt-2 text-sm text-muted-foreground">{selectedLog?.removed_at ? 'Removed · preserved in archive' : selectedLog?.reviewed ? 'Reviewed' : selectedLog ? 'Awaiting review' : 'Not submitted'}</p></header>
      <TaskLogForm key={`${currentSelection.userId}-${currentSelection.period}-${selectedLog?.id || 'new'}`} initial={selectedLog || emptyDuties()} readOnly={!admin && (currentSelection.period !== week || Boolean(selectedLog?.removed_at))} onSave={save} />
      {admin && selectedLog && <TaskLogAdminReview key={`${selectedLog.id}-${selectedLog.updated_at}`} log={selectedLog} onUpdate={review} />}
      {!admin && selectedLog?.admin_notes && <section className="border-t border-border pt-6"><h3 className="text-lg font-semibold">Admin notes</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">{selectedLog.admin_notes}</p></section>}
    </section> : <section className="space-y-4">
      <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search task logs" className="pl-10" placeholder="Search username" value={search} onChange={e => setSearch(e.target.value)} /></div>
      {tab === 'weekly' && admin && flagFilter !== 'all' && <Button variant="link" className="px-0" onClick={() => setFlagFilter('all')}>Showing: {flagFilter} · Clear filter</Button>}
      {tab === 'archive' && <div className="flex items-center gap-3"><Checkbox id="include-removed" checked={includeRemoved} onCheckedChange={value => setIncludeRemoved(value === true)} /><Label htmlFor="include-removed">Include removed logs</Label></div>}
      {tab === 'weekly' ? weeklyMembers.map(member => {
        const log = logs.find(item => item.user_id === member.id && item.week_start === week);
        const past = history(member.id);
        return <article key={member.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-5"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="break-all font-sans text-base font-semibold">{member.username}</h3><FlagBadge log={log?.removed_at ? null : log} /></div>{admin && <p className="mt-1 text-xs text-muted-foreground">History: {past.weeks} weeks · {past.met} met · {past.standout} standout</p>}<p className="mt-1 text-sm text-muted-foreground">{log?.removed_at ? 'Removed' : log ? `${log.events}/1 event · ${log.hours}/4.5 hours · ${log.trainings}/2 trainings` : 'Not submitted'}</p>{log?.reviewed && <p className="mt-2 flex items-center gap-1 text-xs text-primary"><CheckCheck className="h-3 w-3" />Reviewed</p>}</div><Button variant="outline" size="sm" aria-label={`Open log for ${member.username}`} onClick={() => setSelected({ userId: member.id, period: week })}>Open log</Button></article>;
      }) : archived.map(log => <article key={log.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-5"><div className="min-w-0"><h3 className="break-all font-sans text-base font-semibold">{profiles.find(member => member.id === log.user_id)?.username || profile.username}</h3><p className="mt-1 text-sm text-muted-foreground">{periodLabel(log.week_start)}</p><div className="mt-1"><FlagBadge log={log} /></div><p className="mt-1 text-xs text-muted-foreground">{log.removed_at ? 'Removed · retained' : log.reviewed ? 'Reviewed' : 'Not reviewed'}</p></div><Button variant="outline" size="sm" aria-label={`Open archived log ${log.id}`} onClick={() => setSelected({ userId: log.user_id, period: log.week_start })}>View log</Button></article>)}
      {tab === 'archive' && !archived.length && <p className="py-10 text-muted-foreground">No archived logs yet.</p>}
      {tab === 'weekly' && !weeklyMembers.length && <p className="py-10 text-muted-foreground">No matching approved members.</p>}
    </section>}
  </div>;
}