import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { ADMIN_USERNAME, usernameEmail } from '../_shared/task-logs.js';

const schema = z.object({ password: z.string().min(1).max(128) }).strict();
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
async function digest(value: string) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))); }
async function matches(a: string, b: string) { const [left, right] = await Promise.all([digest(a), digest(b)]); let diff = 0; for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]; return diff === 0; }

// Public first-login setup: the private setup password is the authorization.
// All later log and approval operations use authenticated database policies.
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405);
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return reply({ error: 'Enter your admin password.' }, 400);
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return reply({ error: 'Account setup is unavailable.' }, 503);
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: existing, error: readError } = await admin.from('profiles').select('id').eq('username', ADMIN_USERNAME).maybeSingle();
    if (readError) throw readError;
    if (existing) return reply({ ready: true }); // Normal Auth login still verifies the password.
    const secret = Deno.env.get('TASK_LOG_ADMIN_PASSWORD');
    if (!secret) return reply({ error: 'The owner password has not been configured.' }, 503);
    const source = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const hash = await digest(`${secret}:${source}`);
    const ipKey = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
    const { data: allowed, error: limitError } = await admin.rpc('task_log_setup_attempt', { _key: ipKey });
    if (limitError) throw limitError;
    if (!allowed) return reply({ error: 'Too many attempts. Try again in ten minutes.' }, 429);
    if (!await matches(parsed.data.password, secret)) return reply({ error: 'Invalid username or password.' }, 401);
    const claim = crypto.randomUUID();
    const { error: claimError } = await admin.from('task_log_owner_claims').insert({ token: claim });
    if (claimError) throw claimError;
    const { error } = await admin.auth.admin.createUser({
      email: usernameEmail(ADMIN_USERNAME), password: parsed.data.password, email_confirm: true,
      user_metadata: { username: ADMIN_USERNAME, _owner_claim: claim },
    });
    if (error) {
      await admin.from('task_log_owner_claims').delete().eq('token', claim);
      console.error('Owner creation rejected', { code: error.code, status: error.status, name: error.name });
      const { data: raced } = await admin.from('profiles').select('id').eq('username', ADMIN_USERNAME).maybeSingle();
      if (!raced) return reply({ error: 'Owner account setup failed. Check the configured password meets account requirements.' }, 400);
    }
    return reply({ ready: true });
  } catch { return reply({ error: 'Account setup failed. Try again.' }, 500); }
});