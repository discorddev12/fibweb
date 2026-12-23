import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

const CLIENT_ID = '1585390314661748908';
const HEAD_ADMIN_ID = '1190294713882923129';

const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  try {
    const { token, action, target, status } = await req.json();
    // Ask Discord who this token belongs to. Never trust an ID sent by the app.
    const res = await fetch('https://discord.com/api/oauth2/@me', { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) return reply({ error: 'Sign in again.' }, 401);
    if (!res.ok) return reply({ error: 'Discord is unavailable.' }, 503);
    const info = await res.json();
    if (info.application?.id !== CLIENT_ID || !info.user?.id) return reply({ error: 'Sign in again.' }, 401);
    const id: string = info.user.id;
    const name: string = info.user.global_name || info.user.username;
    const head = id === HEAD_ADMIN_ID;

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const check = <T extends { error: unknown }>(r: T) => { if (r.error) throw r.error; return r; };

    if (action === 'check') {
      const { data } = check(await db.from('app_access').select('status').eq('discord_id', id).maybeSingle());
      const mine = head ? 'approved' : data?.status ?? 'pending';
      check(await db.from('app_access').upsert({ discord_id: id, discord_name: name, status: mine }));
      return reply({ status: mine, head_admin: head, name });
    }

    if (!head) return reply({ error: 'Not allowed.' }, 403);
    if (action === 'set' || action === 'remove') {
      if (!/^\d{15,21}$/.test(target) || target === HEAD_ADMIN_ID) return reply({ error: 'Invalid Discord ID.' }, 400);
      if (action === 'remove') check(await db.from('app_access').delete().eq('discord_id', target));
      else {
        if (status !== 'approved' && status !== 'blocked') return reply({ error: 'Invalid status.' }, 400);
        check(await db.from('app_access').upsert({ discord_id: target, status }));
      }
    } else if (action !== 'list') return reply({ error: 'Unknown action.' }, 400);
    const { data } = check(await db.from('app_access').select('discord_id, discord_name, status').order('created_at', { ascending: false }));
    return reply({ rows: data });
  } catch (error) {
    console.error(error);
    return reply({ error: 'Something went wrong.' }, 500);
  }
});
