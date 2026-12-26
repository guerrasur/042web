// Genera los datos de /escuchados2026 a partir de la playlist. Se corre a mano; la página no consulta ninguna API.
// Uso: node scripts/generar-escuchados.mjs   (necesita ffmpeg para convertir las tapas)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PLAYLIST = 'PLgFYKksXzwuIVwSSWFoGarqwwBKljW1ry';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const page = join(root, 'escuchados2026');
const covers = join(page, 'tapas');
// Enlaces de Spotify verificados y correcciones de nombre, artista o año, por álbum de YouTube Music.
// "omitir": true deja un disco afuera de la página.
const manual = JSON.parse(readFileSync(join(root, 'scripts', 'escuchados-manual.json'), 'utf8'));
mkdirSync(covers, { recursive: true });

async function browse(browseId) {
  const response = await fetch('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0', origin: 'https://music.youtube.com' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'es', gl: 'AR' } }, browseId }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`YouTube Music respondió ${response.status} para ${browseId}.`);
  return response.json();
}
function findAll(node, key, found = []) {
  if (node && typeof node === 'object') for (const [name, value] of Object.entries(node)) {
    if (name === key) found.push(value);
    findAll(value, key, found);
  }
  return found;
}
const text = node => (node?.runs || []).map(run => run.text).join('');
const slug = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function saveCover(url, id) {
  const sizes = [[`${id}.webp`, 192], [`${id}-grande.webp`, 480]];
  if (sizes.every(([file]) => existsSync(join(covers, file)))) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`No se pudo bajar la tapa de ${id}.`);
  const input = Buffer.from(await response.arrayBuffer());
  for (const [file, size] of sizes) {
    const result = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', 'pipe:0', '-vf', `scale=${size}:${size}:force_original_aspect_ratio=increase:flags=lanczos,crop=${size}:${size}`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '78', join(covers, file)], { input });
    if (result.status !== 0) throw new Error(`ffmpeg falló con la tapa de ${id}: ${result.error?.message || result.stderr}`);
  }
}

const tracks = findAll(await browse(`VL${PLAYLIST}`), 'musicResponsiveListItemRenderer');
if (!tracks.length) throw new Error('La playlist vino vacía; no se modificó nada.');
const discs = new Array(tracks.length);
const pending = [...tracks.entries()];
let omitted = 0;
await Promise.all(Array.from({ length: 5 }, async () => {
  while (pending.length) {
    const [index, track] = pending.shift();
    const song = text(track.flexColumns[0].musicResponsiveListItemFlexColumnRenderer.text);
    const albumId = JSON.stringify(track.flexColumns).match(/MPREb_[\w-]+/)?.[0];
    if (!albumId) { console.warn(`DUDOSO: "${song}" (${index + 1}) no trae álbum; queda afuera hasta resolverlo.`); continue; }
    if (manual[albumId]?.omitir) { omitted++; continue; }
    const album = await browse(albumId);
    const header = findAll(album, 'musicResponsiveHeaderRenderer')[0];
    const list = JSON.stringify(album).match(/OLAK5uy_[\w-]+/)?.[0];
    const fixed = manual[albumId] || {};
    if (!manual[albumId]) console.warn(`NUEVO: "${text(header.title)}" (${albumId}) no está en escuchados-manual.json; queda sin Spotify.`);
    const nombre = fixed.nombre || text(header.title);
    const artista = fixed.artista || text(header.straplineTextOne);
    const id = slug(nombre) || albumId;
    await saveCover(findAll(header.thumbnail, 'thumbnails')[0].at(-1).url, id);
    discs[index] = {
      id, orden: index + 1, nombre, artista,
      anio: fixed.anio || Number(text(header.subtitle).match(/\d{4}/)?.[0]) || null,
      tapa: `tapas/${id}.webp`, tapaGrande: `tapas/${id}-grande.webp`,
      youtubeMusic: list ? `https://music.youtube.com/playlist?list=${list}` : null,
      spotify: fixed.spotify ? `https://open.spotify.com/album/${fixed.spotify}` : null,
    };
  }
}));
const result = discs.filter(Boolean).map((disc, index) => ({ ...disc, orden: index + 1 }));
const repeated = result.filter((disc, index) => result.findIndex(other => other.id === disc.id) !== index);
if (repeated.length) throw new Error(`Discos con el mismo id: ${repeated.map(disc => disc.id).join(', ')}.`);
writeFileSync(join(page, 'discos.json'), JSON.stringify(result, null, 1) + '\n');

// Solo se agregan los discos que faltan: lo escrito nunca se modifica.
const descriptions = join(page, 'descripciones.txt');
let current = existsSync(descriptions) ? readFileSync(descriptions, 'utf8') : '';
const missing = result.filter(disc => !current.includes(`[${disc.id}]`));
if (missing.length) {
  if (current && !current.endsWith('\n')) current += '\n';
  if (current) current += '\n';
  writeFileSync(descriptions, current + missing.map(disc => `## ${disc.nombre} — ${disc.artista} [${disc.id}]\n\n`).join('\n'));
}
console.log(`${result.length} de ${tracks.length} discos (${omitted} omitidos a pedido); ${missing.length} bloques nuevos en descripciones.txt; ${result.filter(disc => !disc.spotify).length} sin Spotify.`);
