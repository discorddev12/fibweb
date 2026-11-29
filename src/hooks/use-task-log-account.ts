import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { TaskProfile } from '@/lib/task-logs';

export function useTaskLogAccount() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<TaskProfile | null>(null);
  const [admin, setAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError || !data.user) { setUser(null); setProfile(null); setAdmin(false); setLoading(false); return; }
    const current = data.user;
    const [profiles, roles] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', current.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', current.id).eq('role', 'admin'),
    ]);
    setUser(current); setProfile(profiles.data); setAdmin(Boolean(roles.data?.length));
    if (profiles.error || roles.error) setError('Unable to load your account. Please retry.');
    else if (!profiles.data) setError('This account has no Task Logs profile.');
    setLoading(false);
  }, []);
  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => { window.setTimeout(() => { if (active) void refresh(); }, 0); });
    void refresh();
    const timer = window.setInterval(() => { if (active) void refresh(); }, 30000);
    return () => { active = false; subscription.unsubscribe(); window.clearInterval(timer); };
  }, [refresh]);
  return { user, profile, admin, loading, error, refresh };
}