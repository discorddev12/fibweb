import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Archive, ClipboardList, Users, CheckCheck, Search, RefreshCw, Flag, Star, Lock, Download, LayoutDashboard, History, LogOut, CalendarDays, Clock, GraduationCap, Eye } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import fibBadge from '@/assets/fib-badge.png';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import TaskLogForm from './TaskLogForm';
import TaskLogAdminReview from './TaskLogAdminReview';
import TaskLogAccounts from './TaskLogAccounts';
import { TaskProfile, TaskLog, Duties, emptyDuties, taskWeek, weekEnd, periodLabel, meetsTargets, performanceFlag } from '@/lib/task-logs';

const FLAG_STYLE = { below: 'border-destructive/60 bg-destructive/10 text-destructive', met: 'border-border bg-muted text-muted-foreground', standout: 'border-success/30 bg-success/10 text-success' } as const;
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

export default function TaskLogsDashboard({ profile, admin, onSignOut }: { profile: TaskProfile; admin: boolean; onSignOut: () => void }) {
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
  const navItems = admin
    ? [{ key: 'weekly', label: 'Dashboard', icon: LayoutDashboard }, { key: 'archive', label: 'Task Log History', icon: History }, { key: 'accounts', label: 'Active Users', icon: Users }]
    : [{ key: 'weekly', label: 'My Task Log', icon: ClipboardList }, { key: 'archive', label: 'History', icon: History }];
  const totalHours = activeLogs.reduce((sum, log) => sum + Number(log.hours), 0);
  const title = tab === 'accounts' ? 'Account Management' : tab === 'archive' ? 'Task Log History' : admin ? 'Task Log Dashboard' : 'My Task Log';
  return <div className="task-hud">
    <aside className="task-sidebar">
      <div className="task-brand"><img src={fibBadge} alt="FIB badge" /><div><strong>PSRP | FIB</strong><span>Task Log System</span></div></div>
      <nav aria-label="Task Logs navigation" className="task-navigation">{navItems.map(item => <button key={item.key} onClick={() => selectTab(item.key)} aria-current={tab === item.key ? 'page' : undefined}><item.icon className="h-4 w-4" />{item.label}{item.key === 'accounts' && profiles.some(p => p.status === 'pending') && <span className="ml-auto rounded bg-primary/15 px-1.5 text-xs text-primary">{profiles.filter(p => p.status === 'pending').length}</span>}</button>)}</nav>
      <div className="task-sidebar-footer"><span className="task-avatar">{profile.username.slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{profile.username}</p><span className="task-role">{admin ? 'ADMIN' : 'COMMAND'}</span></div><Button variant="ghost" size="icon" aria-label="Sign out" onClick={onSignOut}><LogOut className="h-4 w-4" /></Button></div>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="task-topbar"><div><h1>{title}</h1><p>{admin ? 'Administrative overview — all approved members' : 'Your duty tracking and requirements'}</p></div><div className="flex flex-wrap items-center gap-3"><span className="hidden items-center gap-2 text-xs text-muted-foreground xl:flex"><CalendarDays className="h-4 w-4" />{new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Berlin' })}</span><Button className="md:hidden" variant="ghost" size="icon" aria-label="Sign out" onClick={onSignOut}><LogOut className="h-4 w-4" /></Button><Button variant="outline" size="icon" aria-label="Refresh task logs" onClick={() => void load()}><RefreshCw className="h-4 w-4" /></Button>{admin && <Button size="sm" variant="outline" onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button>}</div></header>
      <div className="task-content">
        {admin && <div className="task-stats">
          {([{ label: 'Active Users', value: approved.length, icon: Users, filter: 'all' }, { label: 'Logs This Week', value: activeLogs.length, icon: ClipboardList, filter: 'all' }, { label: 'Total Hours', value: totalHours.toFixed(1), icon: Clock, filter: 'all' }, { label: 'Promotion Candidates', value: approved.filter(m => flagOf(m.id) === 'standout').length, icon: Star, filter: 'standout' }, { label: 'Below / Missing', value: approved.filter(m => ['below', 'missing'].includes(flagOf(m.id))).length, icon: Flag, filter: 'below' }, { label: 'Requirement Met', value: approved.filter(m => flagOf(m.id) === 'met').length, icon: CheckCheck, filter: 'met' }] as const).map((stat, index) => <button key={stat.label} className="task-stat" onClick={() => { setTab('weekly'); setSelected(null); setFlagFilter(stat.filter); }}><span className={`task-stat-icon task-stat-tone-${index}`}><stat.icon className="h-5 w-5" /></span><div><p>{stat.label}</p><strong>{stat.value}</strong><span>{index === 3 ? 'Above weekly targets' : index === 4 ? 'Needs your attention' : 'Current weekly period'}</span></div></button>)}
        </div>}
        <div className="task-period"><div><p className="text-sm font-semibold">{periodLabel(week)}</p><p className="mt-1 text-xs text-muted-foreground">Every Friday to Friday · Central European time</p></div><span className="flex items-center gap-2 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5 text-primary" />Logs lock in {lockCountdown(week)}</span></div>
        {error && <div role="alert" className="text-sm text-destructive">{error}<Button variant="link" onClick={() => void load()}>Retry</Button></div>}
        {loading ? <p role="status" className="py-8 text-muted-foreground">Loading task logs…</p> : tab === 'accounts' && admin ? <section className="task-panel p-5"><TaskLogAccounts profiles={profiles} ownerId={profile.id} onChange={load} /></section> : currentSelection ? <section className="space-y-5">
          {(admin || tab === 'archive') && <Button variant="ghost" size="sm" onClick={() => setSelected(null)}><ArrowLeft className="h-4 w-4" />Back to logs</Button>}
          <div className="task-member"><span className="task-avatar">{(selectedProfile?.username || profile.username).slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><h2 className="break-all font-sans text-lg font-semibold">{selectedProfile?.username || profile.username}</h2><p className="mt-1 text-xs text-muted-foreground">{selectedLog?.removed_at ? 'Removed · preserved in archive' : selectedLog?.reviewed ? 'Reviewed by administration' : selectedLog ? 'Saved · awaiting review' : 'No log submitted yet'}</p></div><FlagBadge log={selectedLog} /><div className="w-full border-t border-border pt-3 text-xs text-muted-foreground sm:w-auto sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0"><p className="font-semibold text-foreground">Current selection</p><p className="mt-1">{periodLabel(currentSelection.period)}</p></div></div>
          <TaskLogForm key={`${currentSelection.userId}-${currentSelection.period}-${selectedLog?.id || 'new'}`} initial={selectedLog || emptyDuties()} readOnly={!admin && (currentSelection.period !== week || Boolean(selectedLog?.removed_at))} onSave={save} />
          {admin && selectedLog && <div className="task-panel p-5"><TaskLogAdminReview key={`${selectedLog.id}-${selectedLog.updated_at}`} log={selectedLog} onUpdate={review} /></div>}
          {!admin && selectedLog?.admin_notes && <section className="task-panel p-5"><h3 className="font-sans text-base font-semibold">Admin notes</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">{selectedLog.admin_notes}</p></section>}
        </section> : <section className="task-panel overflow-hidden">
          <div className="task-table-toolbar"><h2 className="flex items-center gap-2 font-sans text-base font-semibold">{tab === 'weekly' ? <Users className="h-4 w-4" /> : <Archive className="h-4 w-4" />}{tab === 'weekly' ? `Active Users (${weeklyMembers.length})` : 'Archived Logs'}</h2><div className="flex flex-wrap items-center gap-2"><div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="Search task logs" className="h-9 pl-9" placeholder="Search users…" value={search} onChange={e => setSearch(e.target.value)} /></div>{tab === 'weekly' && admin && <Button size="sm" variant="outline" disabled={bulkBusy || !activeLogs.some(l => !l.reviewed)} onClick={() => void bulkReview()}><CheckCheck className="h-4 w-4" />Mark all reviewed</Button>}</div></div>
          {tab === 'weekly' && flagFilter !== 'all' && <Button variant="link" className="mx-4" onClick={() => setFlagFilter('all')}>Showing: {flagFilter} · Clear filter</Button>}
          {tab === 'archive' && <div className="flex items-center gap-3 px-5 py-3"><Checkbox id="include-removed" checked={includeRemoved} onCheckedChange={value => setIncludeRemoved(value === true)} /><Label htmlFor="include-removed">Include removed logs</Label></div>}
          <div className="overflow-x-auto"><table className="task-table"><thead><tr><th>User</th><th>{tab === 'weekly' ? 'Task Log (Current Period)' : 'Period'}</th><th>Performance</th><th>Last Updated</th><th className="text-right">Actions</th></tr></thead><tbody>
            {tab === 'weekly' ? weeklyMembers.map(member => { const log = logs.find(item => item.user_id === member.id && item.week_start === week); const past = history(member.id); return <tr key={member.id}><td><div className="flex items-center gap-3"><span className="task-avatar task-avatar-small">{member.username.slice(0, 1).toUpperCase()}</span><div><p className="font-semibold">{member.username}</p><p className="mt-1 flex items-center gap-1.5 text-xs text-success"><span className="h-1.5 w-1.5 rounded-full bg-success" />Active</p></div></div></td><td><div className="flex gap-1.5">{[{ icon: CalendarDays, value: `${log?.events || 0}/1` }, { icon: Clock, value: `${log?.hours || 0}/4.5` }, { icon: GraduationCap, value: `${log?.trainings || 0}/2` }].map((d, i) => <span key={i} className="task-duty-chip"><d.icon className="h-3.5 w-3.5 text-info" />{d.value}</span>)}</div><p className="mt-2 text-[11px] text-muted-foreground">History: {past.weeks} weeks · {past.met} met · {past.standout} standout</p></td><td><FlagBadge log={log?.removed_at ? null : log} /><p className="mt-1 text-xs text-muted-foreground">{log?.removed_at ? 'Removed' : log?.reviewed ? 'Reviewed' : log ? 'Awaiting review' : 'Not submitted'}</p></td><td className="text-xs text-muted-foreground">{log ? new Date(log.updated_at).toLocaleString('en-GB', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</td><td><Button variant="outline" size="sm" aria-label={`Open log for ${member.username}`} onClick={() => setSelected({ userId: member.id, period: week })}><Eye className="h-3.5 w-3.5" />View</Button></td></tr>; }) : archived.map(log => <tr key={log.id}><td className="font-semibold">{profiles.find(member => member.id === log.user_id)?.username || profile.username}</td><td>{periodLabel(log.week_start)}</td><td><FlagBadge log={log} /><p className="mt-1 text-xs text-muted-foreground">{log.removed_at ? 'Removed · retained' : log.reviewed ? 'Reviewed' : 'Not reviewed'}</p></td><td className="text-xs text-muted-foreground">{new Date(log.updated_at).toLocaleDateString('en-GB')}</td><td><Button variant="outline" size="sm" aria-label={`Open archived log ${log.id}`} onClick={() => setSelected({ userId: log.user_id, period: log.week_start })}><Eye className="h-3.5 w-3.5" />View</Button></td></tr>)}
          </tbody></table></div>
          {(tab === 'archive' ? !archived.length : !weeklyMembers.length) && <p className="p-8 text-center text-sm text-muted-foreground">{tab === 'archive' ? 'No archived logs yet.' : 'No matching approved members.'}</p>}
        </section>}
        <p className="flex items-center gap-2 text-[11px] text-muted-foreground"><Lock className="h-3 w-3" />{admin ? 'Command oversight · all records are preserved in the archive.' : 'Private activity record · edit and save your duties until Friday midnight.'}</p>
      </div>
    </div>
  </div>;
}
