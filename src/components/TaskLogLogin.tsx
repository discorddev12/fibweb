import { useState } from 'react';
import { ShieldCheck, LogIn, UserPlus } from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ADMIN_USERNAME, normalizeUsername, usernameEmail } from '@/lib/task-logs';

export default function TaskLogLogin() {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const handle = normalizeUsername(username); const email = usernameEmail(handle);
      if (mode === 'signup') {
        if (handle === ADMIN_USERNAME) throw new Error('This username is reserved for the administrator. Use Sign in.');
        if (password !== confirm) throw new Error('Passwords do not match.');
        const { data, error: failure } = await supabase.auth.signUp({ email, password, options: { data: { username: handle }, emailRedirectTo: window.location.origin } });
        if (failure) throw failure;
        if (!data.session) throw new Error('Your account was created but is not signed in. Try signing in or contact the administrator.');
      } else {
        if (handle === ADMIN_USERNAME) {
          const { error: failure } = await supabase.functions.invoke('task-log-owner', { body: { password } });
          if (failure instanceof FunctionsHttpError) { const payload = await failure.context.json().catch(() => null); throw new Error(payload?.error || 'Unable to initialize the owner account.'); }
          if (failure) throw failure;
        }
        const { error: failure } = await supabase.auth.signInWithPassword({ email, password });
        if (failure) throw new Error('Invalid username or password.');
      }
      setPassword(''); setConfirm('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to sign in.'); } finally { setBusy(false); }
  }
  return <div className="mx-auto w-full max-w-md py-6">
    <ShieldCheck className="mb-6 h-10 w-10 text-primary" />
    <Tabs value={mode} onValueChange={value => { setMode(value); setError(''); }}><TabsList className="mb-7 grid w-full grid-cols-2"><TabsTrigger value="login"><LogIn className="mr-2 h-4 w-4" />Sign in</TabsTrigger><TabsTrigger value="signup"><UserPlus className="mr-2 h-4 w-4" />Create a user</TabsTrigger></TabsList></Tabs>
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-2"><Label htmlFor="task-username">Username</Label><Input id="task-username" autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} minLength={3} maxLength={32} required disabled={busy} /></div>
      <div className="space-y-2"><Label htmlFor="task-password">Password</Label><Input id="task-password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} minLength={mode === 'signup' ? 8 : 1} maxLength={128} required disabled={busy} /></div>
      {mode === 'signup' && <div className="space-y-2"><Label htmlFor="task-confirm">Confirm password</Label><Input id="task-confirm" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required disabled={busy} /></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Request account' : 'Sign in'}</Button>
    </form>
  </div>;
}