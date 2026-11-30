import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Archive, ClipboardList, Users, CheckCheck, Search, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import TaskLogForm from './TaskLogForm';
import TaskLogAdminReview from './TaskLogAdminReview';
import TaskLogAccounts from './TaskLogAccounts';
import { TaskProfile, TaskLog, Duties, emptyDuties, taskWeek, periodLabel, meetsTargets } from '@/lib/task-logs';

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
  const weeklyMembers = approved.filter(member => member.username.includes(search.toLowerCase()));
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
  const selectTab = (value: string) => { setTab(value); setSelected(null); setSearch(''); };
  return <div className="space-y-7">
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-4"><div><p className="text-sm font-semibold">{periodLabel(week)}</p><p className="mt-1 text-xs text-muted-foreground">Friday 00:00 – Friday 00:00 · Central European time</p></div><Button variant="ghost" size="icon" aria-label="Refresh task logs" title="Refresh task logs" onClick={() => void load()}><RefreshCw /></Button></div>
    {admin && <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
      {[['Submitted', activeLogs.length], ['Targets met', activeLogs.filter(meetsTargets).length], ['Not submitted', approved.filter(member => !activeLogs.some(log => log.user_id === member.id)).length], ['Pending accounts', profiles.filter(member => member.status === 'pending').length]].map(([label, value]) => <div key={label} className="border-l-2 border-primary pl-4"><p className="text-2xl font-semibold">{value}</p><p className="mt-1 text-sm text-muted-foreground">{label}</p></div>)}
    </div>}
    <Tabs value={tab} onValueChange={selectTab}><TabsList className="h-auto flex-wrap"><TabsTrigger value="weekly"><ClipboardList className="mr-2 h-4 w-4" />This week</TabsTrigger><TabsTrigger value="archive"><Archive className="mr-2 h-4 w-4" />Archive</TabsTrigger>{admin && <TabsTrigger value="accounts"><Users className="mr-2 h-4 w-4" />Accounts</TabsTrigger>}</TabsList></Tabs>
    {error && <div role="alert" className="text-sm text-destructive">{error}<Button variant="link" onClick={() => void load()}>Retry</Button></div>}
    {loading ? <p role="status" className="py-8 text-muted-foreground">Loading task logs…</p> : tab === 'accounts' && admin ? <TaskLogAccounts profiles={profiles} ownerId={profile.id} onChange={load} /> : currentSelection ? <section className="space-y-6">
      {(admin || tab === 'archive') && <Button variant="ghost" onClick={() => setSelected(null)}><ArrowLeft />Back to logs</Button>}
      <header><p className="break-all text-sm text-primary">{selectedProfile?.username || profile.username}</p><h2 className="mt-2 text-2xl font-bold">TASK LOG</h2><p className="mt-2 text-sm text-muted-foreground">Date: {periodLabel(currentSelection.period)}</p><p className="mt-2 text-sm text-muted-foreground">{selectedLog?.removed_at ? 'Removed · preserved in archive' : selectedLog?.reviewed ? 'Reviewed' : selectedLog ? 'Awaiting review' : 'Not submitted'}</p></header>
      <TaskLogForm key={`${currentSelection.userId}-${currentSelection.period}-${selectedLog?.id || 'new'}`} initial={selectedLog || emptyDuties()} readOnly={!admin && (currentSelection.period !== week || Boolean(selectedLog?.removed_at))} onSave={save} />
      {admin && selectedLog && <TaskLogAdminReview key={`${selectedLog.id}-${selectedLog.updated_at}`} log={selectedLog} onUpdate={review} />}
      {!admin && selectedLog?.admin_notes && <section className="border-t border-border pt-6"><h3 className="text-lg font-semibold">Admin notes</h3><p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">{selectedLog.admin_notes}</p></section>}
    </section> : <section className="space-y-4">
      <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search task logs" className="pl-10" placeholder="Search username" value={search} onChange={e => setSearch(e.target.value)} /></div>
      {tab === 'archive' && <div className="flex items-center gap-3"><Checkbox id="include-removed" checked={includeRemoved} onCheckedChange={value => setIncludeRemoved(value === true)} /><Label htmlFor="include-removed">Include removed logs</Label></div>}
      {tab === 'weekly' ? weeklyMembers.map(member => {
        const log = logs.find(item => item.user_id === member.id && item.week_start === week);
        return <article key={member.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-5"><div className="min-w-0"><h3 className="break-all font-sans text-base font-semibold">{member.username}</h3><p className="mt-1 text-sm text-muted-foreground">{log?.removed_at ? 'Removed' : log ? `${log.events}/1 event · ${log.hours}/4.5 hours · ${log.trainings}/2 trainings` : 'Not submitted'}</p>{log?.reviewed && <p className="mt-2 flex items-center gap-1 text-xs text-primary"><CheckCheck className="h-3 w-3" />Reviewed</p>}</div><Button variant="outline" size="sm" aria-label={`Open log for ${member.username}`} onClick={() => setSelected({ userId: member.id, period: week })}>Open log</Button></article>;
      }) : archived.map(log => <article key={log.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-5"><div className="min-w-0"><h3 className="break-all font-sans text-base font-semibold">{profiles.find(member => member.id === log.user_id)?.username || profile.username}</h3><p className="mt-1 text-sm text-muted-foreground">{periodLabel(log.week_start)}</p><p className="mt-1 text-xs text-muted-foreground">{log.removed_at ? 'Removed · retained' : log.reviewed ? 'Reviewed' : 'Not reviewed'}</p></div><Button variant="outline" size="sm" aria-label={`Open archived log ${log.id}`} onClick={() => setSelected({ userId: log.user_id, period: log.week_start })}>View log</Button></article>)}
      {tab === 'archive' && !archived.length && <p className="py-10 text-muted-foreground">No archived logs yet.</p>}
      {tab === 'weekly' && !weeklyMembers.length && <p className="py-10 text-muted-foreground">No matching approved members.</p>}
    </section>}
  </div>;
}