// Comentarios del blog: nombre y texto, sin cuenta. Los guarda todos un solo objeto con su base.
import { DurableObject } from 'cloudflare:workers';

const HORA = 3600e3, POR_CONEXION = 6;
const limpio = (x, largo) => typeof x === 'string' ? x.normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, largo) : '';

export class Libro extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS comentarios (id INTEGER PRIMARY KEY AUTOINCREMENT, entrada TEXT NOT NULL, nombre TEXT NOT NULL, texto TEXT NOT NULL, fecha INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS por_entrada ON comentarios (entrada, id)');
    // Quién comentó en la última hora. Se guarda resumido y se borra al pasar la hora.
    this.sql.exec('CREATE TABLE IF NOT EXISTS recientes (navegador TEXT NOT NULL, conexion TEXT NOT NULL, fecha INTEGER NOT NULL)');
  }
  leer(entrada) {
    return this.sql.exec('SELECT id, nombre, texto, fecha FROM (SELECT * FROM comentarios WHERE entrada = ? ORDER BY id DESC LIMIT 300) ORDER BY id', entrada).toArray();
  }
  puede(navegador, conexion) {
    this.sql.exec('DELETE FROM recientes WHERE fecha < ?', Date.now() - HORA);
    // Por navegador uno; por conexión varios, así los que comparten wifi pueden comentar todos
    return !this.sql.exec('SELECT 1 FROM recientes WHERE navegador = ? LIMIT 1', navegador).toArray().length
      && this.sql.exec('SELECT COUNT(*) AS n FROM recientes WHERE conexion = ?', conexion).one().n < POR_CONEXION;
  }
  sumar(entrada, nombre, texto, navegador, conexion) {
    if (!this.puede(navegador, conexion)) return null;
    const fecha = Date.now();
    this.sql.exec('INSERT INTO recientes VALUES (?, ?, ?)', navegador, conexion, fecha);
    return this.sql.exec('INSERT INTO comentarios (entrada, nombre, texto, fecha) VALUES (?, ?, ?, ?) RETURNING id, nombre, texto, fecha', entrada, nombre, texto, fecha).one();
  }
  borrar(id) {
    return this.sql.exec('DELETE FROM comentarios WHERE id = ?', id).rowsWritten > 0;
  }
}

async function resumen(env, texto) {
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.CLAVE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(texto))))).slice(0, 24);
}
async function humano(env, token, ip) {
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret: env.TURNSTILE, response: token, remoteip: ip }) });
    return (await r.json()).success === true;
  } catch { return false; }
}

export default {
  async fetch(pedido, env) {
    const origen = pedido.headers.get('origin') || '', permitido = env.SITIOS.split(' ').includes(origen);
    const cabeceras = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'origin', ...(permitido && { 'access-control-allow-origin': origen }) };
    const dar = (dato, status = 200) => Response.json(dato, { status, headers: cabeceras });
    if (pedido.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cabeceras, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    const libro = env.LIBRO.get(env.LIBRO.idFromName('blog')), url = new URL(pedido.url), entradaBien = x => /^[a-z0-9]{1,60}$/.test(x || '');

    if (pedido.method === 'GET') {
      const entrada = url.searchParams.get('entrada');
      return entradaBien(entrada) ? dar(await libro.leer(entrada)) : dar({ error: 'entrada' }, 400);
    }
    if (pedido.method === 'DELETE') {
      if (!env.CLAVE || pedido.headers.get('authorization') !== 'Bearer ' + env.CLAVE) return dar({ error: 'clave' }, 403);
      return dar({ borrado: await libro.borrar(Number(url.searchParams.get('id'))) });
    }
    if (pedido.method !== 'POST') return dar({ error: 'metodo' }, 405);
    if (!permitido) return dar({ error: 'origen' }, 403);
    const ip = pedido.headers.get('cf-connecting-ip') || 'local';
    if (!(await env.FRENO.limit({ key: ip })).success) return dar({ error: 'otro' }, 429);
    if (Number(pedido.headers.get('content-length')) > 12000) return dar({ error: 'largo' }, 413);
    let d; try { d = JSON.parse(await pedido.text()); } catch { d = null; }
    const nombre = limpio(d?.nombre, 40).replace(/\s+/g, ' '), texto = limpio(d?.texto, 1000);
    if (!entradaBien(d?.entrada) || !nombre || !texto || !/^[\w-]{16,64}$/.test(d.navegador || '')) return dar({ error: 'datos' }, 400);
    const [navegador, conexion] = await Promise.all([resumen(env, 'n ' + d.navegador), resumen(env, 'c ' + ip)]);
    if (!await libro.puede(navegador, conexion)) return dar({ error: 'otro' }, 429);
    if (typeof d.token !== 'string' || !d.token || d.token.length > 2048 || !await humano(env, d.token, ip)) return dar({ error: 'captcha' }, 403);
    const hecho = await libro.sumar(d.entrada, nombre, texto, navegador, conexion);
    return hecho ? dar(hecho, 201) : dar({ error: 'otro' }, 429);
  }
};
