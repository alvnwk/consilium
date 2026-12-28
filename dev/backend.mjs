// Imitation locale de Supabase (comptes + fonctions) au-dessus du vrai supabase.sql, pour essayer et tester.
// Rien ici n'est publié : GitHub Pages ne sert que le dossier docs/.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const root = new URL('../', import.meta.url);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', json: 'application/json', webmanifest: 'application/manifest+json' };

export async function createDatabase() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, password text not null, email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  await db.exec(await readFile(new URL('supabase.sql', root), 'utf8'));
  return db;
}

export async function startServer(db, port = 0) {
  const sessions = new Map(); // jeton -> identifiant du compte (local et jetable)
  const session = (id) => {
    const access = randomBytes(24).toString('hex');
    sessions.set(access, id);
    return { access_token: access, refresh_token: access, expires_in: 3600 };
  };

  async function handle(path, body, uid) {
    if (path === '/auth/v1/signup') {
      const found = await db.query('select 1 from auth.users where email = lower($1)', [body.email]);
      if (found.rows.length) return [422, { msg: 'Un compte existe déjà avec cette adresse.' }];
      const { rows } = await db.query('insert into auth.users (email, password) values (lower($1), $2) returning id', [body.email, body.password]);
      return [200, session(rows[0].id)];
    }
    if (path === '/auth/v1/token') {
      const { rows } = await db.query('select id from auth.users where email = lower($1) and password = $2', [body.email, body.password]);
      return rows.length ? [200, session(rows[0].id)] : [400, { error_description: 'E-mail ou mot de passe incorrect.' }];
    }
    if (path === '/auth/v1/logout') return [200, {}];
    if (path === '/auth/v1/recover') return [200, {}];
    const name = /^\/rest\/v1\/rpc\/(asm_[a-z_]+)$/.exec(path)?.[1];
    if (!name) return [404, { msg: 'Introuvable.' }];
    const keys = Object.keys(body).filter((k) => /^p_[a-z0-9_]+$/.test(k));
    const values = keys.map((k) => (body[k] !== null && typeof body[k] === 'object' ? JSON.stringify(body[k]) : body[k]));
    try {
      const result = await db.transaction(async (tx) => {
        await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid || '']);
        return tx.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, values);
      });
      return [200, result.rows[0].r];
    } catch (error) {
      return [400, { code: error.code, message: error.message }];
    }
  }

  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://local');
    const send = (status, type, content) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(content); };
    try {
      if (req.method !== 'GET') {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks).toString() || '{}') || {};
        const uid = sessions.get(req.headers.authorization?.slice(7));
        // Comme Supabase : un jeton inconnu ou périmé est refusé avec un 401.
        const [status, data] = req.headers.authorization && !uid ? [401, { msg: 'Session expirée.' }] : await handle(pathname, body, uid);
        return send(status, 'application/json', JSON.stringify(data));
      }
      if (pathname === '/config.js') {
        return send(200, TYPES.js, "window.CONSILIUM = { supabaseUrl: location.origin, supabaseAnonKey: 'local' };");
      }
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (!/^[\w./-]+$/.test(file) || file.includes('..')) return send(404, 'text/plain', 'Introuvable.');
      send(200, TYPES[file.split('.').pop()] || 'text/plain', await readFile(new URL(`docs/${file}`, root)));
    } catch {
      send(404, 'text/plain', 'Introuvable.');
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return server;
}
