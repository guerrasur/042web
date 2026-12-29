// Arma una entrada de nota de voz en blog/<carpeta>/ y la suma primera en blog/index.html. Requiere ffmpeg.
// Uso: node scripts/nota-de-voz.mjs <audio> <carpeta> <AAAA-MM-DD> "<título>" <transcripcion.txt> [foto para el final] ["<serie>"]
// La serie va arriba del título, por ejemplo "Nota de pensamientos #1".
// La transcripción va en texto común, con un renglón vacío entre párrafos. Se puede repetir para corregirla.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [audio, folder, date, title, textFile, photo, series] = process.argv.slice(2);
if (!textFile || !/^[a-z0-9-]+$/.test(folder) || !/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Uso: node scripts/nota-de-voz.mjs <audio> <carpeta> <AAAA-MM-DD> "<título>" <transcripcion.txt>');
const blog = join(dirname(dirname(fileURLToPath(import.meta.url))), 'blog'), out = join(blog, folder);
mkdirSync(out, { recursive: true });
const ffmpeg = (args, options) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 29, ...options });
// Sin los datos del archivo original (fecha, lugar, aparato)
ffmpeg(['-i', audio, '-map', '0:a:0', '-map_metadata', '-1', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '96k', join(out, 'nota.mp3')]);
if (photo) ffmpeg(['-i', photo, '-map_metadata', '-1', '-vf', "scale='min(1280,iw)':-2", '-c:v', 'libwebp', '-quality', '88', join(out, 'foto.webp')]);
const raw = ffmpeg(['-i', join(out, 'nota.mp3'), '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
const samples = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1)));
const bars = 120, levels = Array.from({ length: bars }, (_, i) => { const from = Math.floor(i * samples.length / bars), to = Math.floor((i + 1) * samples.length / bars); let sum = 0; for (let k = from; k < to; k++) sum += samples[k] ** 2; return Math.sqrt(sum / Math.max(1, to - from)); });
const top = Math.max(...levels, 1), wave = levels.map(v => Math.round(Math.sqrt(v / top) * 100)).join(), seconds = Math.round(samples.length / 800) / 10;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = new Date(date + 'T12:00:00Z').toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const text = `“${readFileSync(textFile, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '').trim()}”`.split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('\n');
const serie = series ? `<p class="serie">${esc(series)}</p>` : '';
const player = src => `<div class="voz" data-duracion="${seconds}" data-onda="${wave}"><button class="play" type="button" aria-label="Escuchar" data-js hidden></button><div class="onda" role="slider" tabindex="0" aria-label="Posición" aria-valuemin="0" data-js hidden><canvas></canvas></div><output class="ahora" data-js hidden></output><audio src="${src}" preload="none" controls></audio></div>`;
const recorder = `<div class="voz grabador" data-duracion="${seconds}" data-onda="${wave}">
<div class="aparato" data-js hidden>
<div class="viva" aria-hidden="true"><canvas></canvas></div>
<div class="onda" aria-hidden="true"><canvas></canvas></div>
<i class="marcha"></i>
<input type="range" min="0" max="${seconds}" step="0.1" value="0" aria-label="Posición">
<div class="horas"><output class="ahora"></output><span class="total"></span></div>
<button class="atras" type="button" data-salto="-5" aria-label="Atrasar 5 segundos"></button>
<button class="play" type="button" aria-label="Escuchar"></button>
<button class="adelante" type="button" data-salto="5" aria-label="Adelantar 5 segundos"></button>
</div>
<audio src="nota.mp3" preload="none" controls></audio>
</div>`;
// Onda en vivo: 12 dibujos por segundo de 40 puntos, cada uno con 40 milisegundos de voz suavizados. blog/voz.js usa los mismos números.
// La altura sale de la fuerza de la voz, sin recortar picos, y baja a casi nada en los silencios.
const points = 40, rate = 12, span = 320, smooth = 9, high = .9, frames = Math.ceil(samples.length / 8000 * rate) + 1, shapes = new Int8Array(frames * points);
const peak = (from, size) => { let top = 0; for (let k = Math.max(0, from); k < from + size && k < samples.length; k++) top = Math.max(top, Math.abs(samples[k])); return top; };
const blocks = Array.from({ length: Math.ceil(samples.length / span) }, (_, i) => peak(i * span, span)), sorted = [...blocks].sort((a, b) => a - b), loud = sorted[Math.floor(sorted.length * .97)] || 1;
const talk = sorted.filter(b => b > loud * .15), normal = talk[talk.length >> 1] || 1, curve = .75 * Math.log(2) / Math.log(Math.max(1.3, loud / normal));
const bell = Array.from({ length: 47 }, (_, i) => Math.exp(-((i - 23) ** 2) / (2 * smooth ** 2)));
for (let f = 0; f < frames; f++) {
  let start = Math.floor(f * 8000 / rate);
  // Hay silencio si el promedio de la fuerza en medio segundo es bajo: así no se apaga entre sílaba y sílaba
  const middle = Math.round(start / span), near = blocks.slice(Math.max(0, middle - 5), middle + 7), mean = near.reduce((a, b) => a + b, 0) / (near.length || 1) / normal;
  const open = Math.min(1, Math.max(0, (mean - .22) / .33)), calm = open * open * (3 - 2 * open), tall = Math.min(2 / 3, (peak(start, span) / normal) ** curve * .42) * high * calm;
  for (let k = 1; k < 160; k++) if (samples[start + k - 1] < 0 && samples[start + k] >= 0) { start += k; break; }
  const line = Array.from({ length: points }, (_, p) => { const at = start + Math.round(p / (points - 1) * span); let sum = 0; for (let k = 0; k < 47; k++) sum += (samples[at + k - 23] || 0) * bell[k]; return sum; }), top = Math.max(1, ...line.map(Math.abs));
  line.forEach((y, p) => { shapes[f * points + p] = Math.round(y / top * tall * 180); });
}
writeFileSync(join(out, 'viva.bin'), shapes);
writeFileSync(join(out, 'index.html'), `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<link rel="icon" type="image/svg+xml" href="../../sun.svg">
<link rel="preload" as="font" href="../../fonts/Sentient-Regular.woff2" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../blog.css">
<link rel="stylesheet" href="../comentarios.css">
<script>if(self!==top)document.documentElement.classList.add("panel")</script>
<script src="../voz.js" defer></script>
<script src="../comentarios.js" defer></script>
</head>
<body>
<main class="nota">
<a class="volver" href="../">← Blog</a>
${serie}<h1>${esc(title)}</h1>
<time datetime="${date}">${day}</time>
${recorder}
<h2>Transcripción</h2>
<div class="texto">
${text}
</div>
${photo ? `<a class="foto" href="foto.webp" aria-label="Ver la foto entera"><img src="foto.webp" alt="" loading="lazy"></a>\n` : ''}</main>
</body>
</html>
`);
const indexFile = join(blog, 'index.html'), mark = `<li data-entrada="${folder}">`, item = `${mark}<time datetime="${date}">${day}</time><article class="mensaje">${serie}<h2><a href="${folder}/">${esc(title)}</a></h2>${player(folder + '/nota.mp3')}</article></li>\n`;
const index = readFileSync(indexFile, 'utf8').split('\n').filter(l => !l.startsWith(mark)).join('\n');
if (!index.includes('<ol class="entradas">\n')) throw new Error('No se encontró la lista en blog/index.html');
writeFileSync(indexFile, index.replace('<ol class="entradas">\n', m => m + item));
console.log(`Lista: blog/${folder}/ (${seconds} s)`);
