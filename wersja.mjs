// Przed każdą publikacją: node wersja.mjs
// Podbija numer wersji w adresach plików (?v=12). Bez tego Discord i przeglądarki potrafią
// przez kilka godzin mieszać stare pliki z nowymi.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const files = ['index.html', 'privacy-policy.html', 'terms-of-service.html', 'statystyki.html', 'jak-grac-w-impostora.html', 'how-to-play-impostor.html', 'sw.js', ...readdirSync('js').map((f) => 'js/' + f)];
const now = Number(readFileSync('sw.js', 'utf8').match(/'impostor-(\d+)'/)[1]);
const v = process.argv[2] === '--zostaw' ? now : now + 1;

for (const f of files) {
  const a = readFileSync(f, 'utf8');
  const b = a
    .replace(/'impostor-\d+'/, `'impostor-${v}'`)
    .replace(/((?:from |import\()'\.{1,2}\/[\w./-]+\.js)(?:\?v=\d+)?'/g, `$1?v=${v}'`)
    .replace(/((?:src|href)="(?:js|css)\/[\w./-]+\.(?:js|css))(?:\?v=\d+)?"/g, `$1?v=${v}"`);
  if (a !== b) writeFileSync(f, b);
}
console.log('wersja', v);
