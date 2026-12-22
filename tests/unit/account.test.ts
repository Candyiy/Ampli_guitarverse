import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { POST } from '../../src/pages/api/account';
import { createPreset } from '../../src/presets/importExport';

let db: PGlite;
vi.mock('pg', () => ({ Pool: class {
  query(sql: string, args: unknown[]) { return db.query(sql, args); }
} }));

it('registra, autentica, aísla bibliotecas y gestiona planes en PostgreSQL', async () => {
  vi.stubEnv('DATABASE_URL','test');
  db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated;');
    for (const file of ['guitarverse_sin_auth','login_gv_demo'])
      await db.exec(readFileSync('supabase/'+file+'.sql','utf8'));
    let token = '';
    const url = new URL('https://localhost/api/account');
    async function call(action: string, params = {}, status = 200) {
      const request = new Request(url, {method:'POST', headers:{origin:url.origin,'x-gv':'1'},body:JSON.stringify({action,...params})});
      const res = await POST({ request, url, clientAddress:'localhost', cookies:{
        get: () => ({value:token}), set: (_:string,t:string) => { token=t; }, delete: () => {token='';}
      }} as unknown as Parameters<typeof POST>[0]);
      const result = await res.json();
      expect(res.status,JSON.stringify(result)).toBe(status);
      return result;
    }
    const alice = { name:'Ana', email:'ana@example.com', password:'test-123456' };
    await call('register',alice);
    const owner = (await call('session')).id;
    const preset = createPreset('Demo',{modules:[],selectedModuleId:null},{levelDb:-12,muted:true,limiterEnabled:true});
    await call('save',{owner,preset});
    expect((await call('list',{owner}))).toHaveLength(1);
    for (const plan of ['monthly','yearly'])
      expect((await call('change',{owner,plan})).plan).toBe(plan);
    await call('logout');
    await call('login',{...alice,password:'incorrecta'},401);
    await call('login',alice);
    expect((await call('session')).id).toBe(owner);
    await call('change',{owner,plan:null});
    await call('register',{...alice,email:'bob@example.com'});
    await call('list',{owner},401);
    expect(await call('list',{owner:(await call('session')).id})).toEqual([]);
  } finally { await db.close(); vi.unstubAllEnvs(); }
},30000);
