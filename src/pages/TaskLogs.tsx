import { useState } from 'react';
import { LogOut, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import Layout from '@/components/Layout';
import { Button } from '@/components/ui/button';
import TaskLogLogin from '@/components/TaskLogLogin';
import TaskLogsDashboard from '@/components/TaskLogsDashboard';
import { useTaskLogAccount } from '@/hooks/use-task-log-account';
import { supabase } from '@/integrations/supabase/client';

export default function TaskLogs() {
  const account = useTaskLogAccount();
  const [error, setError] = useState('');
  async function signOut() {
    const { error: failure } = await supabase.auth.signOut();
    if (failure) setError('Unable to sign out. Please try again.');
  }
  return <Layout><div className="container mx-auto max-w-6xl px-4 py-10 sm:py-14">
    <header className="mb-8 flex flex-wrap items-center justify-between gap-5"><div><p className="text-xs font-semibold text-primary">FEDERAL INVESTIGATION BUREAU</p><h1 className="mt-3 text-4xl font-bold">Task Logs</h1>{account.profile && <p className="mt-3 break-all text-sm text-muted-foreground">{account.profile.username} {account.admin && '· Administrator'}</p>}</div>{account.user && <Button variant="outline" onClick={() => void signOut()}><LogOut />Sign out</Button>}</header>
    {(error || account.error) && <p role="alert" className="mb-5 text-sm text-destructive">{error || account.error}<Button variant="link" onClick={() => void account.refresh()}>Retry</Button></p>}
    {account.loading ? <p role="status" className="py-12 text-muted-foreground">Checking account…</p> : !account.user ? <TaskLogLogin /> : !account.profile ? null : account.profile.status !== 'approved' ? <section className="mx-auto max-w-lg py-12 text-center"><Clock className="mx-auto mb-5 h-12 w-12 text-primary" /><h2 className="text-2xl font-bold">{account.profile.status === 'pending' ? 'Pending approval' : account.profile.status === 'rejected' ? 'Account request declined' : 'Account suspended'}</h2><p className="mt-4 text-sm text-muted-foreground">{account.profile.status === 'pending' ? 'Your account is waiting for administrator approval.' : 'Contact the administrator about your account access.'}</p><Button className="mt-6" variant="outline" onClick={() => void account.refresh()}><RefreshCw />Check approval</Button></section> : <><div className="mb-5 flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4" />{account.admin ? 'COMMAND OVERSIGHT' : 'PERSONAL ACTIVITY RECORD'}</div><TaskLogsDashboard key={account.user.id} profile={account.profile} admin={account.admin} /></>}
  </div></Layout>;
}