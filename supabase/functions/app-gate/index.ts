import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

const CLIENT_ID = '1585390314661748908';
const HEAD_ADMIN_ID = '1190294713882923129';
const OWNER_USERNAME = 'exorcist.aaron';

const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  try {
    const input = await req.json();
    const { token, action } = input;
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

    const body_ = input;
    const { data: mineRow } = check(await db.from('app_access').select('status, head_admin, task_user_id').eq('discord_id', id).maybeSingle());
    const status_ = head ? 'approved' : mineRow?.status ?? 'pending';
    const isHead = head || (status_ === 'approved' && !!mineRow?.head_admin);
    const targets = async () => check(await db.from('app_settings').select('events, hours, trainings').eq('id', 1).single()).data;

    if (action === 'check') {
      check(await db.from('app_access').upsert({ discord_id: id, discord_name: name, status: status_ }));
      const t = await targets();
      return reply({ status: status_, head_admin: isHead, owner: head, name, targets: { events: t.events, hours: Number(t.hours), trainings: t.trainings } });
    }
    if (status_ !== 'approved') return reply({ error: 'Not allowed.' }, 403);

    // One Task Log account per Discord user.
    if (action === 'register') {
      const username = String(body_.username ?? '').trim().toLowerCase();
      const password = String(body_.password ?? '');
      if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return reply({ error: 'Use 3-32 letters, numbers, dots, underscores or hyphens.' }, 400);
      if (username === OWNER_USERNAME) return reply({ error: 'This username is reserved.' }, 400);
      if (password.length < 8 || password.length > 128) return reply({ error: 'Password must be 8-128 characters.' }, 400);
      const old = mineRow?.task_user_id;
      if (old) {
        const { data: still } = check(await db.from('profiles').select('id').eq('id', old).maybeSingle());
        if (still) return reply({ error: 'You already have an account. Contact Aaron.' }, 409);
        check(await db.from('app_access').update({ task_user_id: null }).eq('discord_id', id));
      }
      const made = await db.auth.admin.createUser({ email: `${username}@tasklogs.fib.local`, password, email_confirm: true, user_metadata: { username } });
      if (made.error || !made.data.user) return reply({ error: 'Could not create the account. The username may be taken.' }, 400);
      // Only claim if nothing else claimed it in the meantime.
      const { data: claimed } = check(await db.from('app_access').update({ task_user_id: made.data.user.id }).eq('discord_id', id).is('task_user_id', null).select('discord_id'));
      if (!claimed?.length) {
        await db.auth.admin.deleteUser(made.data.user.id);
        return reply({ error: 'You already have an account. Contact Aaron.' }, 409);
      }
      return reply({ ok: true });
    }

    if (!isHead) return reply({ error: 'Not allowed.' }, 403);
    const ownerOnly = () => reply({ error: 'Only the owner can do that.' }, 403);
    const target = String(body_.target ?? '');
    if (['set', 'remove', 'reset_limit', 'head'].includes(action)) {
      if (!/^\d{15,21}$/.test(target) || target === HEAD_ADMIN_ID) return reply({ error: 'Invalid Discord ID.' }, 400);
      const { data: row } = check(await db.from('app_access').select('head_admin').eq('discord_id', target).maybeSingle());
      if (row?.head_admin && !head) return ownerOnly();
    }

    if (action === 'set') {
      if (body_.status !== 'approved' && body_.status !== 'blocked') return reply({ error: 'Invalid status.' }, 400);
      check(await db.from('app_access').upsert({ discord_id: target, status: body_.status, ...(body_.status === 'blocked' ? { head_admin: false } : {}) }));
    } else if (action === 'remove') {
      // Removing also forgets their account limit.
      check(await db.from('app_access').delete().eq('discord_id', target));
    } else if (action === 'reset_limit') {
      check(await db.from('app_access').update({ task_user_id: null }).eq('discord_id', target));
    } else if (action === 'head') {
      if (!head) return ownerOnly();
      check(await db.from('app_access').update({ head_admin: !!body_.value, ...(body_.value ? { status: 'approved' } : {}) }).eq('discord_id', target));
    } else if (action === 'clear_pending') {
      check(await db.from('app_access').delete().eq('status', 'pending'));
    } else if (action === 'delete_accounts') {
      // Only junk can be deleted: pending or rejected accounts that are not admins.
      const ids = Array.isArray(body_.ids) ? body_.ids.slice(0, 200) : [];
      if (ids.length) {
        const { data: junk } = check(await db.from('profiles').select('id, username').in('id', ids).in('status', ['pending', 'rejected']));
        const { data: admins } = check(await db.from('user_roles').select('user_id').eq('role', 'admin'));
        for (const p of junk ?? []) {
          if (p.username === OWNER_USERNAME || admins?.some(a => a.user_id === p.id)) continue;
          check(await db.auth.admin.deleteUser(p.id));
          check(await db.from('app_access').update({ task_user_id: null }).eq('task_user_id', p.id));
        }
      }
    } else if (action === 'overseer') {
      if (!head) return ownerOnly();
      const { data: p } = check(await db.from('profiles').select('username, status').eq('id', String(body_.id)).maybeSingle());
      if (!p || p.username === OWNER_USERNAME || p.status !== 'approved') return reply({ error: 'Approve that account first.' }, 400);
      if (body_.value) check(await db.from('user_roles').upsert({ user_id: body_.id, role: 'admin' }, { onConflict: 'user_id,role' }));
      else check(await db.from('user_roles').delete().eq('user_id', body_.id).eq('role', 'admin'));
    } else if (action === 'targets') {
      const events = Number(body_.events), hours = Number(body_.hours), trainings = Number(body_.trainings);
      if (!Number.isInteger(events) || !Number.isInteger(trainings) || events < 1 || trainings < 1 || !(hours >= 0.5) || hours > 168 || events > 1000 || trainings > 1000)
        return reply({ error: 'Events and trainings must be whole numbers from 1. Hours must be 0.5 to 168.' }, 400);
      check(await db.from('app_settings').update({ events, hours, trainings }).eq('id', 1));
    } else if (action !== 'list') return reply({ error: 'Unknown action.' }, 400);

    const { data: rows } = check(await db.from('app_access').select('discord_id, discord_name, status, head_admin, task_user_id').order('created_at', { ascending: false }));
    const { data: profiles } = check(await db.from('profiles').select('id, username, status').order('username'));
    const { data: admins } = check(await db.from('user_roles').select('user_id').eq('role', 'admin'));
    const t = await targets();
    return reply({
      rows: rows.map(({ task_user_id, ...r }) => ({ ...r, has_account: !!task_user_id })),
      accounts: profiles.filter(p => p.username !== OWNER_USERNAME).map(p => ({ ...p, overseer: admins.some(a => a.user_id === p.id) })),
      targets: { events: t.events, hours: Number(t.hours), trainings: t.trainings },
    });
  } catch (error) {
    console.error(error);
    return reply({ error: 'Something went wrong.' }, 500);
  }
});
