import type { APIRoute } from 'astro';
import { Pool } from 'pg';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { validatePresetObject } from '../../presets/schema';

export const prerender = false;
let pool: Pool | undefined;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const derive = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
    (err, key) => err ? reject(err) : resolve(key)));
const attempts = new Map<string, number>();
let reset = 0;
let active = 0;
function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export const POST: APIRoute = async ({ request, cookies, url, clientAddress }) => {
  if (request.headers.get('origin') !== url.origin || request.headers.get('x-gv') !== '1')
    return reply('Origen no permitido.', 403);
  const connectionString = process.env.DATABASE_URL || import.meta.env.DATABASE_URL;
  if (!connectionString) return reply('Falta DATABASE_URL en el servidor de Guitarverse.', 503);
  pool ??= new Pool({ connectionString, max: 5, connectionTimeoutMillis: 6000 });
  const db = pool;
  const token = cookies.get('gv_session')?.value ?? '';
  try {
    const body = await request.json();
    const { action } = body;
    if (action === 'register' || action === 'login') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const name = String(body.name ?? '').trim();
      const password = body.password;
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof password !== 'string' || password.length < 8 || password.length > 256 ||
          (action === 'register' && (!name || name.length > 80)))
        return reply('Revisa tu correo, nombre y contraseña (8 a 256 caracteres).', 400);
      if (Date.now() >= reset) { attempts.clear(); reset = Date.now() + 60000; }
      const count = attempts.get(clientAddress) ?? 0;
      if (count >= 12 || active >= 2) return reply('Espera un minuto y vuelve a intentarlo.', 429);
      attempts.set(clientAddress, count + 1);
      active++;
      try {
        const current = (await db.query('select id,password_hash from gv_demo.usuarios where correo=$1',[email])).rows[0];
        const [salt, hash] = current?.password_hash?.split(':') ?? [randomBytes(16).toString('hex')];
        const key = await derive(password, salt);
        let id = current?.id;
        if (action === 'register') {
          const created = await db.query(
            'insert into gv_demo.usuarios(nombre,correo,password_hash) values($1,$2,$3) on conflict do nothing returning id',
            [name, email, salt + ':' + key.toString('hex')]);
          if (!created.rows.length) return reply('Correo ya registrado. Usa otro o inicia sesión.', 409);
          id = created.rows[0].id;
        } else if (!hash || !timingSafeEqual(key, Buffer.from(hash, 'hex'))) {
          return reply('Correo o contraseña incorrectos.', 401);
        }
        const next = randomBytes(32).toString('hex');
        await db.query('delete from gv_demo.sesiones where vence <= now() or token_hash=$1',[digest(token)]);
        await db.query('insert into gv_demo.sesiones(token_hash,usuario_id) values($1,$2)',[digest(next),id]);
        cookies.set('gv_session', next, { path: '/', httpOnly: true, sameSite: 'lax',
          secure: url.protocol === 'https:', maxAge: 604800 });
        return reply(true);
      } finally { active--; }
    }
    if (action === 'logout') {
      await db.query('delete from gv_demo.sesiones where token_hash=$1',[digest(token)]);
      cookies.delete('gv_session', { path: '/' });
      return reply(true);
    }
    const user = token ? (await db.query(
      'select u.id,u.nombre as name,u.correo as email from gv_demo.sesiones s join gv_demo.usuarios u on u.id=s.usuario_id where token_hash=$1 and vence>now()',
      [digest(token)])).rows[0] : null;
    if (action === 'session') return reply(user ?? null);
    if (!user || user.id !== body.owner) return reply('Cambió la sesión. Recarga el estudio.', 401);
    const id = user.id;
    switch (action) {
      case 'list':
        return reply((await db.query('select preset from gv_demo.presets where owner_id=$1',[id])).rows.map(r => r.preset));
      case 'save': {
        let preset;
        try { preset = validatePresetObject(body.preset, {strict:true}).preset; }
        catch { return reply('Preset inválido.',400); }
        await db.query('insert into gv_demo.presets(owner_id,id,preset) values($1,$2,$3) on conflict(owner_id,id) do update set preset=excluded.preset',
          [id,preset.id,JSON.stringify(preset)]);
        return reply(true);
      }
      case 'delete':
        await db.query('delete from gv_demo.presets where owner_id=$1 and id=$2',[id,body.id]);
        return reply(true);
      case 'plan':
        return reply((await db.query('select plan,expires_at from gv_demo.suscripciones where owner_id=$1',[id])).rows[0] ?? null);
      case 'change':
        if (body.plan === null) {
          await db.query('delete from gv_demo.suscripciones where owner_id=$1',[id]);
          return reply(null);
        }
        if (!['monthly','yearly'].includes(body.plan)) return reply('Plan inválido.',400);
        return reply((await db.query('insert into gv_demo.suscripciones(owner_id,plan) values($1,$2) on conflict(owner_id) do update set plan=excluded.plan returning plan,expires_at',[id,body.plan])).rows[0]);
      default: return reply('Acción inválida.',400);
    }
  } catch {
    return reply('No se pudo acceder a gv_demo. Revisa la conexión y las tablas del servidor.',503);
  }
};
