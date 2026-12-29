// Arma una entrada de nota de voz en blog/<carpeta>/ y la suma primera en blog/index.html. Requiere ffmpeg.
// Uso: node scripts/nota-de-voz.mjs <audio> <carpeta> <AAAA-MM-DD> "<título>" <transcripcion.txt> [foto de cabecera] ["<serie>"]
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
if (photo) ffmpeg(['-i', photo, '-map_metadata', '-1', '-vf', "scale='min(1280,iw)':-2", '-c:v', 'libwebp', '-quality', '88', join(out, 'cabecera.webp')]);
const raw = ffmpeg(['-i', join(out, 'nota.mp3'), '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
const samples = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1)));
const bars = 120, levels = Array.from({ length: bars }, (_, i) => { const from = Math.floor(i * samples.length / bars), to = Math.floor((i + 1) * samples.length / bars); let sum = 0; for (let k = from; k < to; k++) sum += samples[k] ** 2; return Math.sqrt(sum / Math.max(1, to - from)); });
const top = Math.max(...levels, 1), wave = levels.map(v => Math.round(Math.sqrt(v / top) * 100)).join(), seconds = Math.round(samples.length / 800) / 10;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = new Date(date + 'T12:00:00Z').toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const text = readFileSync(textFile, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '').trim().split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('\n');
const serie = series ? `<p class="serie">${esc(series)}</p>` : '';
const player = src => `<div class="voz" data-duracion="${seconds}" data-onda="${wave}"><button type="button" aria-label="Escuchar" hidden></button><div class="onda" role="slider" tabindex="0" aria-label="Posición" aria-valuemin="0" hidden><canvas></canvas></div><output hidden></output><audio src="${src}" preload="none" controls></audio></div>`;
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
<script>if(self!==top)document.documentElement.classList.add("panel")</script>
<script src="../voz.js" defer></script>
</head>
<body>
<main class="nota">
<a class="volver" href="../">← Blog</a>
${serie}<h1>${esc(title)}</h1>
<time datetime="${date}">${day}</time>
${photo ? `<a class="cabecera" href="cabecera.webp" aria-label="Ver la foto entera"><img src="cabecera.webp" alt=""></a>
` : ''}${player('nota.mp3')}
<h2>Transcripción</h2>
<div class="texto">
${text}
</div>
</main>
</body>
</html>
`);
const indexFile = join(blog, 'index.html'), mark = `<li data-entrada="${folder}">`, item = `${mark}<time datetime="${date}">${day}</time><article class="mensaje">${serie}<h2><a href="${folder}/">${esc(title)}</a></h2>${player(folder + '/nota.mp3')}</article></li>\n`;
const index = readFileSync(indexFile, 'utf8').split('\n').filter(l => !l.startsWith(mark)).join('\n');
if (!index.includes('<ol class="entradas">\n')) throw new Error('No se encontró la lista en blog/index.html');
writeFileSync(indexFile, index.replace('<ol class="entradas">\n', m => m + item));
console.log(`Lista: blog/${folder}/ (${seconds} s)`);
