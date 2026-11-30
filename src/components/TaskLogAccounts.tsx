import { useState } from 'react';
import { UserCheck, UserX, ShieldOff } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { TaskProfile } from '@/lib/task-logs';

export default function TaskLogAccounts({ profiles, ownerId, onChange }: { profiles: TaskProfile[]; ownerId: string; onChange: () => Promise<void> }) {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const members = profiles.filter(profile => profile.id !== ownerId && profile.username.includes(search.toLowerCase())).sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || a.username.localeCompare(b.username));
  async function status(profile: TaskProfile, value: string) {
    setBusy(profile.id); setError('');
    try {
      const { data, error: failure } = await supabase.from('profiles').update({ status: value }).eq('id', profile.id).select('id');
      if (failure) throw failure;
      if (!data?.length) throw new Error('Account update was not permitted.');
      await onChange();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update account.'); } finally { setBusy(''); }
  }
  return <section className="space-y-5"><Input aria-label="Search accounts" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search username" />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!members.length && <p className="py-8 text-muted-foreground">No member accounts found.</p>}
    {members.map(profile => <article key={profile.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-5">
      <div className="min-w-0"><h3 className="break-all font-sans text-base font-semibold">{profile.username}</h3><p className="mt-1 text-sm capitalize text-muted-foreground">{profile.status}</p></div>
      <div className="flex flex-wrap gap-2">
        {profile.status !== 'approved' && <Button size="sm" disabled={Boolean(busy)} onClick={() => void status(profile, 'approved')}><UserCheck />Approve {profile.username}</Button>}
        {profile.status === 'pending' && <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void status(profile, 'rejected')}><UserX />Reject</Button>}
        {profile.status === 'approved' && <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void status(profile, 'suspended')}><ShieldOff />Suspend</Button>}
      </div>
    </article>)}
  </section>;
}