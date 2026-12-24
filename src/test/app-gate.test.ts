// Exercise the supplied Deno handler without sending tokens or writes to live services.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const source = readFileSync('supabase/functions/app-gate/index.ts', 'utf8').replace(/^import .*;\n/gm, '');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const head = '1190294713882923129';

function gate(id = '123456789012345678', application = '1585390314661748908', existing: string | null = null) {
  let handler: (req: Request) => Promise<Response>;
  const writes: object[] = [];
  let reads = 0;
  const db = { from: () => ({
    select: () => { reads++; return {
      eq: () => ({ maybeSingle: async () => ({ data: existing ? { status: existing } : null, error: null }) }),
      order: async () => ({ data: [], error: null }),
    }; },
    upsert: async (row: object) => { writes.push(row); return { error: null }; },
    delete: () => ({ eq: async () => ({ error: null }) }),
  }) };
  new Function('Deno', 'createClient', 'corsHeaders', 'fetch', code)(
    { serve: (fn: typeof handler) => { handler = fn; }, env: { get: () => 'test-only' } },
    () => db, {}, async () => new Response(JSON.stringify({ application: { id: application }, user: { id, username: 'test.agent' } })),
  );
  return {
    writes,
    reads: () => reads,
    request: (body: object) => handler(new Request('http://localhost/app-gate', { method: 'POST', body: JSON.stringify({ token: 'test-only', ...body }) })),
  };
}

describe('desktop Discord access rules', () => {
  it('rejects a token for another Discord application before accessing records', async () => {
    const app = gate(head, 'another-app');
    expect((await app.request({ action: 'list' })).status).toBe(401);
    expect(app.reads()).toBe(0);
  });
  it('starts new members pending', async () => {
    const app = gate();
    expect(await (await app.request({ action: 'check' })).json()).toMatchObject({ status: 'pending', head_admin: false });
    expect(app.writes).toHaveLength(1);
  });
  it('keeps blocked members blocked when checking access', async () => {
    const app = gate(undefined, undefined, 'blocked');
    expect(await (await app.request({ action: 'check' })).json()).toMatchObject({ status: 'blocked' });
  });
  it('always approves the designated head administrator', async () => {
    const app = gate(head, undefined, 'blocked');
    expect(await (await app.request({ action: 'check' })).json()).toMatchObject({ status: 'approved', head_admin: true });
  });
  it.each(['list', 'set', 'remove'])('denies member action %s', async action => {
    const app = gate();
    expect((await app.request({ action, target: head, status: 'approved' })).status).toBe(403);
    expect(app.reads()).toBe(0);
    expect(app.writes).toHaveLength(0);
  });
  it('lets the head administrator approve another Discord ID', async () => {
    const app = gate(head);
    expect((await app.request({ action: 'set', target: '123456789012345678', status: 'approved' })).status).toBe(200);
    expect(app.writes).toEqual([{ discord_id: '123456789012345678', status: 'approved' }]);
  });
  it('prevents the head administrator from removing their own access', async () => {
    const app = gate(head);
    expect((await app.request({ action: 'remove', target: head })).status).toBe(400);
  });
});