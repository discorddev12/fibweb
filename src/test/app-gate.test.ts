// Exercise the exact supplied handler with isolated services; never write live accounts.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const source = readFileSync('supabase/functions/app-gate/index.ts', 'utf8').replace(/^import .*;\n/gm, '');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const head = '1190294713882923129';
const member = '123456789012345678';
type Row = Record<string, unknown>;
function gate({ id = member, application = '1585390314661748908', status = 'approved', delegated = false, linked = null as string | null, targetHead = false, claimed = true, profiles = [] as Row[], admins = [] as Row[] } = {}) {
  let handler!: (req: Request) => Promise<Response>;
  const writes: { table: string; action: string; row?: Row; filters: unknown[] }[] = [];
  const created: Row[] = [], deleted: string[] = [];
  let reads = 0;
  const db = {
    from: (table: string) => {
      let action = 'read'; let row: Row | undefined; const filters: unknown[][] = [];
      const result = () => {
        if (action !== 'read') { writes.push({ table, action, row, filters }); return { data: claimed ? [{ discord_id: id }] : [], error: null }; }
        reads++;
        if (table === 'app_settings') return { data: { events: 1, hours: '4.5', trainings: 2 }, error: null };
        if (table === 'app_access') {
          const eq = filters.find(f => f[0] === 'eq' && f[1] === 'discord_id');
          return { data: eq ? (eq[2] === id ? { status, head_admin: delegated, task_user_id: linked } : { head_admin: targetHead }) : [], error: null };
        }
        if (table === 'profiles') {
          if (filters.some(f => f[0] === 'eq')) return { data: profiles[0] ?? null, error: null };
          return { data: profiles.filter(p => filters.every(f => f[0] !== 'in' || (f[2] as unknown[]).includes(p[f[1] as string]))), error: null };
        }
        return { data: admins, error: null };
      };
      const chain = {
        select: (_columns?: string) => chain,
        eq: (key: string, value: unknown) => { filters.push(['eq', key, value]); return chain; },
        is: (key: string, value: unknown) => { filters.push(['is', key, value]); return chain; },
        in: (key: string, value: unknown[]) => { filters.push(['in', key, value]); return chain; },
        order: (_key: string, _options?: unknown) => chain,
        maybeSingle: async () => result(), single: async () => result(),
        update: (value: Row) => { action = 'update'; row = value; return chain; },
        upsert: (value: Row, _options?: unknown) => { action = 'upsert'; row = value; return chain; },
        delete: () => { action = 'delete'; return chain; },
        then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
      }; return chain;
    },
    auth: { admin: {
      createUser: async (row: Row) => { created.push(row); return { data: { user: { id: 'new-account' } }, error: null }; },
      deleteUser: async (id: string) => { deleted.push(id); return { error: null }; },
    } },
  };
  new Function('Deno', 'createClient', 'corsHeaders', 'fetch', code)(
    { serve: (fn: typeof handler) => { handler = fn; }, env: { get: () => 'test-only' } },
    () => db, {}, async () => new Response(JSON.stringify({ application: { id: application }, user: { id, username: 'test.agent' } })),
  );
  return { writes, created, deleted, reads: () => reads,
    request: (body: Row) => handler(new Request('http://localhost/app-gate', { method: 'POST', body: JSON.stringify({ token: 'test-only', ...body }) })),
  };
}

describe('desktop Discord access rules', () => {
  it('rejects another Discord application before accessing records', async () => {
    const app = gate({ id: head, application: 'another-app' });
    expect((await app.request({ action: 'list' })).status).toBe(401); expect(app.reads()).toBe(0);
  });
  it('starts new members pending and returns duty targets', async () => {
    const app = gate({ status: 'pending' });
    expect(await (await app.request({ action: 'check' })).json()).toMatchObject({ status: 'pending', head_admin: false, targets: { events: 1, hours: 4.5, trainings: 2 } });
    expect(app.writes[0].row).toMatchObject({ status: 'pending' });
  });
  it('keeps blocked members blocked', async () => {
    expect(await (await gate({ status: 'blocked', delegated: true }).request({ action: 'check' })).json()).toMatchObject({ status: 'blocked', head_admin: false });
  });
  it('always approves the designated owner', async () => {
    expect(await (await gate({ id: head, status: 'blocked' }).request({ action: 'check' })).json()).toMatchObject({ status: 'approved', head_admin: true, owner: true });
  });
  it.each(['list', 'set', 'remove', 'register'])('denies pending member action %s', async action => {
    const app = gate({ status: 'pending' });
    expect((await app.request({ action, target: member })).status).toBe(403); expect(app.writes).toHaveLength(0); expect(app.created).toHaveLength(0);
  });
  it('lets a delegated head approve an ordinary member', async () => {
    const app = gate({ id: '222222222222222222', delegated: true });
    expect((await app.request({ action: 'set', target: member, status: 'approved' })).status).toBe(200);
    expect(app.writes[0].row).toEqual({ discord_id: member, status: 'approved' });
  });
  it('blocks delegated heads from changing another head', async () => {
    expect((await gate({ delegated: true, targetHead: true }).request({ action: 'remove', target: '333333333333333333' })).status).toBe(403);
  });
  it.each(['head', 'overseer'])('keeps %s delegation owner-only', async action => {
    expect((await gate({ delegated: true }).request({ action, target: '333333333333333333' })).status).toBe(403);
  });
  it('prevents owner self-removal', async () => {
    expect((await gate({ id: head }).request({ action: 'remove', target: head })).status).toBe(400);
  });
  it('registers an approved member with admin createUser and a conditional claim', async () => {
    const app = gate(); expect((await app.request({ action: 'register', username: ' TEST.agent ', password: 'test-password' })).status).toBe(200);
    expect(app.created[0]).toMatchObject({ email: 'test.agent@tasklogs.fib.local', email_confirm: true, user_metadata: { username: 'test.agent' } });
    expect(app.writes[0].filters).toContainEqual(['is', 'task_user_id', null]);
  });
  it('reserves the owner username', async () => {
    const app = gate(); expect((await app.request({ action: 'register', username: 'exorcist.aaron', password: 'test-password' })).status).toBe(400); expect(app.created).toHaveLength(0);
  });
  it('rejects a second linked account', async () => {
    const app = gate({ linked: 'existing', profiles: [{ id: 'existing' }] });
    expect((await app.request({ action: 'register', username: 'test.agent', password: 'test-password' })).status).toBe(409); expect(app.created).toHaveLength(0);
  });
  it('cleans up a losing concurrent account claim', async () => {
    const app = gate({ claimed: false }); expect((await app.request({ action: 'register', username: 'test.agent', password: 'test-password' })).status).toBe(409); expect(app.deleted).toEqual(['new-account']);
  });
  it('allows valid desktop duty targets', async () => {
    const app = gate({ id: head }); expect((await app.request({ action: 'targets', events: 2, hours: 6, trainings: 3 })).status).toBe(200);
    expect(app.writes[0]).toMatchObject({ table: 'app_settings', row: { events: 2, hours: 6, trainings: 3 } });
  });
  it('rejects invalid duty targets without writes', async () => {
    const app = gate({ id: head }); expect((await app.request({ action: 'targets', events: 0, hours: 200, trainings: 1 })).status).toBe(400); expect(app.writes).toHaveLength(0);
  });
  it('deletes only pending or rejected non-admin accounts', async () => {
    const app = gate({ id: head, profiles: [{ id: 'junk', username: 'junk', status: 'pending' }, { id: 'admin', username: 'admin', status: 'pending' }, { id: 'approved', username: 'approved', status: 'approved' }], admins: [{ user_id: 'admin' }] });
    expect((await app.request({ action: 'delete_accounts', ids: ['junk', 'admin', 'approved'] })).status).toBe(200); expect(app.deleted).toEqual(['junk']);
  });
});
