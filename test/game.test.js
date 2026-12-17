import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as G from '../js/game.js';
import { WORDS } from '../js/words.js';
import { missing, setLang, T } from '../js/i18n.js';
import { snap, cues } from '../js/sound.js';
import { MODES, modeOf } from '../js/stats.js';
import { roundKey, halve, sealRound, openRound, newIdentity, idOf } from '../js/net.js';

function room(n, cfg = {}) {
  const S = G.newRoom('ABCDE', 'p0', { ...G.DEFAULT_CFG, ...cfg }, 0);
  for (let i = 0; i < n; i++) assert.equal(G.join(S, { id: 'p' + i, name: 'G' + i, pub: 'k' + i }, 0), null);
  return S;
}
const ids = (S) => S.r.order;
const ready = (S, t = 1) => ids(S).forEach((id) => G.act(S, id, { t: 'gotowe' }, t));
const alive = (S, t) => S.ps.forEach((p) => { p.seen = t; });

const lap = (S, t = 2) => { const n = ids(S).length; for (let i = 0; i < n; i++) assert.ok(G.act(S, G.turnOf(S.r), { t: 'slowo', v: 'abc' + S.r.idx, i: S.r.idx }, t)); };

test('po każdej kolejce jest głosowanie, a „gramy dalej” i remis dają następną', () => {
  const S = room(5);
  G.act(S, 'p0', { t: 'start' }, 1); assert.equal(S.phase, 'karty'); assert.equal(S.sec.imps.length, 1);
  ready(S); assert.equal(S.phase, 'kolejka');
  assert.ok(!G.act(S, ids(S).find((x) => x !== G.turnOf(S.r)), { t: 'slowo', v: 'x', i: 0 }, 2));
  lap(S); assert.equal(S.phase, 'glosowanie');
  ids(S).forEach((p) => G.act(S, p, { t: 'glos', v: 'dalej' }, 3));
  assert.equal(S.phase, 'kolejka'); assert.equal(S.r.lap, 2); assert.equal(S.r.note, 'dalej'); assert.deepEqual(S.r.voted, []);
  lap(S); assert.equal(S.phase, 'glosowanie');
  const o = ids(S);
  [[0, 1], [1, 0], [2, 1], [3, 0], [4, 'dalej']].forEach(([a, b]) => G.act(S, o[a], { t: 'glos', v: b === 'dalej' ? b : o[b] }, 3));
  assert.equal(S.r.note, 'remis'); assert.equal(S.r.lap, 3);
  lap(S); assert.equal(S.r.words.length, 15);
  const imp = S.sec.imps[0], other = o.find((x) => x !== imp);
  o.forEach((p) => G.act(S, p, { t: 'glos', v: p === imp ? other : imp }, 4));
  assert.equal(S.phase, 'ostatnia');
  G.act(S, imp, { t: 'zgaduje', v: 'na pewno nie to' }, 5);
  assert.equal(S.phase, 'wynik'); assert.equal(S.r.out.how, 'zlapany');
  assert.equal(S.ps.find((p) => p.id === imp).score, 0); assert.equal(S.ps.find((p) => p.id === other).score, 2);
});

test('gra nie ciągnie się w nieskończoność', () => {
  const S = room(3, { style: 'blisko' }); G.act(S, 'p0', { t: 'start' }, 1); ready(S);
  for (let i = 0; i < G.MAX_LAPS; i++) { assert.equal(S.phase, 'rozmowa'); G.act(S, 'p0', { t: 'dalej' }, 2); ids(S).forEach((p) => G.act(S, p, { t: 'glos', v: 'dalej' }, 3)); }
  assert.equal(S.phase, 'wynik'); assert.equal(S.r.out.how, 'uciekl');
});

test('co widzi impostor: każdy przełącznik działa osobno', () => {
  const d = { word: 'hot dog', cat: 'jedzenie', hints: ['stacja', 'bułka'], imps: ['a', 'b'], fake: null };
  const c = (see) => G.cardFor(G.cleanCfg({ see }, { ...G.DEFAULT_CFG, see: { cat: false, assoc: 0, first: false, len: false, mates: false, other: false } }), d, 'a');
  assert.deepEqual(c({}), { imp: true, lang: 'pl', cat: null, hints: [], first: null, len: null, mates: null });
  assert.equal(c({ cat: true }).cat, 'jedzenie'); assert.deepEqual(c({ assoc: 2 }).hints, ['stacja', 'bułka']); assert.equal(c({ first: true }).first, 'H');
  assert.deepEqual(c({ len: true }).len, [3, 3]); assert.deepEqual(c({ mates: true }).mates, ['b']);
});

test('inne hasło: impostor nie dowiaduje się, że ściemnia', () => {
  for (let i = 0; i < 60; i++) {
    const S = room(4, { see: { ...G.DEFAULT_CFG.see, other: true } }); G.act(S, 'p0', { t: 'start' }, 1);
    const c = G.cardFor(S.cfg, S.sec, S.sec.imps[0]);
    assert.equal(c.imp, false); assert.notEqual(c.word, S.sec.word); assert.equal(c.cat, S.sec.cat);
    assert.deepEqual(Object.keys(c), Object.keys(G.cardFor(S.cfg, S.sec, ids(S).find((x) => !S.sec.imps.includes(x)))));
  }
});

test('złapany impostor zgaduje hasło mimo literówki i braku ogonków', () => {
  assert.ok(G.sameWord('zolw', 'żółw')); assert.ok(G.sameWord('jajecznca', 'jajecznica')); assert.ok(!G.sameWord('kot', 'koń')); assert.ok(!G.sameWord('', 'kot'));
  assert.ok(G.leaks('Pierogi ruskie', 'pierogi'));
});

test('widok publiczny nie zdradza hasła, ról ani głosów', () => {
  for (const kind of ['slowa', 'rysunek']) {
    const S = room(4, { kind, custom: '' });
    G.act(S, 'p0', { t: 'start' }, 1);
    S.sec.word = 'TAJNEHASLO'; S.sec.cat = 'TAJNAKAT';
    const pub = JSON.stringify(G.publicView(S));
    assert.ok(!pub.includes('TAJNE') && !pub.includes('TAJNAKAT') && !pub.includes('imps":[') && !pub.includes('"used"'));
    const c = G.cardFor(S.cfg, S.sec, S.sec.imps[0]);
    assert.ok(!JSON.stringify(c).includes('TAJNEHASLO'));
  }
});

test('niespodzianki: 0 i wszyscy impostorzy kończą się poprawnie', () => {
  const how = new Set();
  for (let i = 0; i < 400; i++) {
    const S = room(4, { chaos: true, style: 'blisko' });
    G.act(S, 'p0', { t: 'start' }, 1); assert.equal(S.r.k, null); ready(S); assert.equal(S.phase, 'rozmowa');
    G.act(S, 'p0', { t: 'dalej' }, 2);
    ids(S).forEach((p) => G.act(S, p, { t: 'glos', v: i % 2 ? 'nikt' : p === ids(S)[0] ? ids(S)[1] : ids(S)[0] }, 3));
    if (S.phase === 'ostatnia') G.act(S, S.r.accused, { t: 'zgaduje', v: S.sec.word }, 4);
    assert.equal(S.phase, 'wynik'); how.add(S.r.out.how);
  }
  for (const h of ['nikt-dobrze', 'nikt-zle', 'wszyscy', 'uciekl']) assert.ok(how.has(h), h);
});

test('powrót: ten sam gracz wraca na swoje miejsce, z punktami, także z innego telefonu', () => {
  const S = room(4);
  S.ps[2].score = 7;
  G.act(S, 'p0', { t: 'start' }, 1);
  const imp = S.sec.imps[0];
  alive(S, 20000); S.ps[2].seen = 0; G.tick(S, 20000);
  assert.equal(S.ps[2].on, false);
  G.join(S, { id: 'p2', name: 'G2', pub: 'k2' }, 21000); assert.equal(S.ps[2].on, true); assert.equal(S.ps[2].score, 7);
  alive(S, 50000); S.ps[2].seen = 21000; G.tick(S, 50000);
  G.join(S, { id: 'nowy', name: 'g2', pub: 'kn' }, 51000);
  assert.equal(S.ps.length, 4); assert.equal(S.ps[2].id, 'nowy'); assert.equal(S.ps[2].score, 7); assert.ok(S.r.order.includes('nowy'));
  if (imp === 'p2') assert.deepEqual(S.sec.imps, ['nowy']);
});

test('nieobecny gracz nie blokuje gry', () => {
  const S = room(4);
  G.act(S, 'p0', { t: 'start' }, 1); ready(S);
  const t = G.turnOf(S.r); if (t === 'p0') G.act(S, 'p0', { t: 'slowo', v: 'a', i: 0 }, 1);
  const c = G.turnOf(S.r), i = S.r.idx;
  alive(S, 19000); S.ps.find((p) => p.id === c).seen = 0; G.tick(S, 19000);
  assert.equal(S.r.idx, i + 1);
});

test('gospodarz: przejęcie po dłuższej nieobecności i zwrot po powrocie', () => {
  const S = room(4); S.host = 'p1';
  alive(S, 15000); S.ps[0].seen = 0; G.tick(S, 15000); assert.equal(S.boss, 'p0');
  alive(S, 30000); S.ps[0].seen = 0; G.tick(S, 30000); assert.equal(S.boss, 'p1');
  G.join(S, { id: 'p0', name: 'G0', pub: 'k0' }, 31000); G.tick(S, 31000); assert.equal(S.boss, 'p0');
});

test('wyjścia w trakcie rundy', () => {
  const S = room(4); G.act(S, 'p0', { t: 'start' }, 1); ready(S);
  G.act(S, S.sec.imps[0], { t: 'wychodze' }, 2); assert.equal(S.r.out.how, 'nawial');
  const R = room(4); G.act(R, 'p0', { t: 'start' }, 1); ready(R);
  for (const id of R.r.order.filter((x) => !R.sec.imps.includes(x))) G.act(R, id, { t: 'wychodze' }, 2);
  assert.equal(R.phase, 'lobby');
});

test('wyproszony gracz nie wraca, pełny pokój odmawia', () => {
  const S = room(20); assert.equal(G.join(S, { id: 'x', name: 'x', pub: 'x' }, 1), 'pelny');
  G.act(S, 'p0', { t: 'wyrzuc', v: 'p3' }, 1); assert.equal(G.join(S, { id: 'p3', name: 'G3', pub: 'k' }, 2), 'ban');
  assert.ok(!G.act(S, 'p1', { t: 'wyrzuc', v: 'p4' }, 1));
});

test('hasła nie powtarzają się, dopóki pula się nie skończy', () => {
  const used = [], cfg = { ...G.DEFAULT_CFG, cats: ['sport'] }, n = G.wordPool(cfg).length, seen = new Set();
  for (let i = 0; i < n; i++) seen.add(G.deal(cfg, ['a', 'b', 'c'], used).word);
  assert.equal(seen.size, n); assert.ok(G.deal(cfg, ['a', 'b', 'c'], used));
});

test('rysunek: turę kończy tylko rysujący, dane są przycinane', () => {
  const S = room(3, { kind: 'rysunek' }); G.act(S, 'p0', { t: 'start' }, 1); ready(S); assert.equal(S.phase, 'rysowanie');
  G.act(S, G.turnOf(S.r), { t: 'rysunek', i: 0, v: [[1, 2, 5000, -4], Array(9000).fill(7)] }, 2);
  assert.deepEqual(S.ink[0][0], [1, 2, 1000, 0]); assert.ok(S.ink[0][1].length <= 1400);
});

test('oba języki mają te same kategorie i poprawne hasła', () => {
  assert.deepEqual(WORDS.en.map((c) => c.id), WORDS.pl.map((c) => c.id));
  for (const lang of ['pl', 'en']) {
    const all = WORDS[lang].flatMap((c) => c.words);
    assert.ok(all.length > 800); assert.equal(new Set(all.map((x) => x.w.toLowerCase())).size, all.length, lang + ': powtórzone hasło');
    for (const x of all) assert.ok(x.w && x.h.length === 2 && x.h.every(Boolean), `${lang}: ${x.w}`);
  }
  const en = G.wordPool({ ...G.DEFAULT_CFG, lang: 'en' }).map((x) => x.w); assert.ok(en.includes('moon') && !en.includes('księżyc'));
});

test('każdy tekst w grze ma angielskie tłumaczenie', () => {
  const src = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const used = [...src.matchAll(/T\([^()]*?'((?:[^'\\]|\\.)*)'(?: : '((?:[^'\\]|\\.)*)')?/g)].flatMap((m) => [m[1], m[2]]).filter((x) => x && /\p{L}/u.test(x) && !['rysunek', 'remis', 'nikt', 'spicy', 'dalej'].includes(x));
  assert.ok(used.length > 150);
  assert.deepEqual([...new Set(used)].filter(missing), []);
  setLang('en'); assert.equal(T('Grę zaczyna {0}', 'Kuba'), 'Kuba starts the game'); setLang('pl'); assert.equal(T('Grę zaczyna {0}', 'Kuba'), 'Grę zaczyna Kuba');
});

test('pokój z graczem z Discorda nie ma kategorii 18+ i nie da się jej włączyć', () => {
  const S = room(3, { cats: ['spicy', 'sport'] }); assert.ok(S.cfg.cats.includes('spicy'));
  G.join(S, { id: 'd', name: 'D', pub: 'd', safe: true }, 1);
  assert.deepEqual(S.cfg.cats, ['sport']);
  G.act(S, 'p0', { t: 'cfg', v: { cats: ['spicy', 'sport'], safe: false } }, 2);
  assert.deepEqual(S.cfg.cats, ['sport']); assert.equal(S.cfg.safe, true);
  assert.ok(G.cleanCfg({ cats: ['spicy'] }).cats.includes('spicy'));
});

test('wszystkie pliki mają ten sam numer wersji', () => {
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const v = read('sw.js').match(/'impostor-(\d+)'/)[1];
  for (const f of ['index.html', 'privacy-policy.html', 'terms-of-service.html', ...readdirSync(new URL('../js', import.meta.url)).map((x) => 'js/' + x)]) {
    const t = read(f);
    for (const m of t.matchAll(/(?:from |import\()'(\.[^']+\.js[^']*)'|(?:src|href)="((?:js|css)\/[^"]+)"/g)) assert.ok((m[1] || m[2]).endsWith('?v=' + v), f + ': ' + (m[1] || m[2]));
  }
});

test('awatar: przyjmujemy tylko poprawny adres z Discorda', () => {
  const ok = '123456789012345678/a_0123456789abcdef0123456789abcdef';
  const S = room(3); G.join(S, { id: 'x', name: 'X', pub: 'x', av: ok }, 1); assert.equal(S.ps[3].av, ok);
  for (const av of ['"><script>', '../../x', '1/2', null, undefined, {}]) { G.join(S, { id: 'x', name: 'X', pub: 'x', av }, 2); assert.equal(S.ps[3].av, null); }
});

test('nick zmienia się razem z tym, jaki gracz ma na Discordzie', () => {
  const S = room(3); G.act(S, 'p0', { t: 'start' }, 1);
  G.join(S, { id: 'p1', name: 'Smerf', pub: 'k1' }, 2); assert.equal(S.ps[1].name, 'Smerf'); assert.equal(S.r.who.p1.name, 'Smerf'); assert.equal(S.ps.length, 3);
  G.join(S, { id: 'p2', name: 'Smerf', pub: 'k2' }, 3); assert.equal(S.ps[2].name, 'Smerf 2'); G.join(S, { id: 'p2', name: 'Smerf', pub: 'k2' }, 4); assert.equal(S.ps[2].name, 'Smerf 2');
});

test('kto nie zdąży, jest oznaczony jako pominięty', () => {
  for (const kind of ['slowa', 'rysunek']) {
    const S = room(3, { style: 'zdalnie', kind }); G.act(S, 'p0', { t: 'start' }, 1);
    for (const p of S.ps) G.act(S, p.id, { t: 'gotowe' }, 2);
    const a = S.r.order[0], b = S.r.order[1], go = (id, t) => G.act(S, id, kind === 'slowa' ? { t: 'slowo', v: 'coś', i: S.r.idx } : { t: 'rysunek', v: [[1, 1, 9, 9]], i: S.r.idx }, t);
    const t = S.r.end; S.ps.forEach((p) => { p.seen = t; }); G.tick(S, t, () => null);
    assert.equal(S.r.miss, a); assert.deepEqual(S.r.skips, [{ p: a, lap: 1 }]); assert.equal(S.chat.at(-1).sys.k, 'miss');
    go(b, t + 1); assert.equal(S.r.miss, null); assert.equal(S.r.skips.length, 1);
  }
});

test('dźwięki grają przy właściwych zdarzeniach', () => {
  const S = room(3, { style: 'zdalnie', kind: 'slowa', last: false }); let me = 'p1', old = snap(S, me);
  const heard = () => { const s = snap(S, me), c = cues(old, s).map((x) => x[0]); old = s; return c; };
  assert.deepEqual(cues(null, old), []); // samo wejście do pokoju nic nie gra
  G.join(S, { id: 'p3', name: 'Nowy', pub: 'k3' }, 0); assert.deepEqual(heard(), ['join']);
  G.act(S, 'p3', { t: 'wychodze' }, 0); assert.deepEqual(heard(), ['leave']);
  G.act(S, 'p0', { t: 'czat', v: 'hej' }, 0); assert.deepEqual(heard(), ['chat']);
  G.act(S, 'p1', { t: 'czat', v: 'moje' }, 0); assert.deepEqual(heard(), []);
  G.act(S, 'p0', { t: 'start' }, 1); assert.deepEqual(heard(), ['start']);
  me = S.r.order[1]; old = snap(S, me);
  S.r.order.forEach((id) => G.act(S, id, { t: 'gotowe' }, 2)); assert.deepEqual(heard(), []);
  G.act(S, S.r.order[0], { t: 'slowo', v: 'raz', i: 0 }, 3); assert.deepEqual(heard(), ['word', 'turn']);
  G.act(S, 'p0', { t: 'dalej' }, 4); assert.deepEqual(heard(), ['skip']);
  G.act(S, S.r.order[2], { t: 'slowo', v: 'trzy', i: 2 }, 5); assert.deepEqual(heard(), ['word', 'vote']);
  const imp = S.sec.imps[0], ok = S.r.order.filter((x) => x !== imp);
  G.act(S, ok[0], { t: 'glos', v: imp }, 6); assert.deepEqual(heard(), ['ballot']);
  G.act(S, ok[1], { t: 'glos', v: imp }, 6); heard();
  G.act(S, imp, { t: 'glos', v: ok[0] }, 6); assert.deepEqual(heard(), ['reveal', 'caught']);
});

test('kopia dla zastępców nie zdradza hasła ani ról', async () => {
  const S = room(4); G.act(S, 'p0', { t: 'start' }, 1);
  const open = G.openCopy(S), txt = JSON.stringify(open);
  assert.equal(open.sec, null); assert.ok(!txt.includes(JSON.stringify(S.sec.word))); assert.ok(!txt.includes('"imps":['));
  const key = roundKey(), [a, b] = halve(key), [c, d] = halve(key), box = await sealRound(key, S.sec);
  assert.deepEqual(await openRound(a, b, box), S.sec);
  for (const [x, y] of [[a, a], [a, c], [a, d], [c, b]]) assert.equal(await openRound(x, y, box), null); // połówki z różnych podziałów nie pasują
  const back = G.withSecret(open, S.sec); assert.deepEqual(back.sec, S.sec); assert.ok(back.used.includes(S.sec.word));
  assert.equal(G.withSecret(open, null).phase, 'lobby');
});
test('id gracza wynika z jego klucza', async () => { const x = await newIdentity(); assert.equal(x.id, await idOf(x.pub)); assert.match(x.id, /^[0-9a-f]{16}$/); });

test('każdy tryb gry ma swój licznik', () => {
  const all = ['blisko', 'zdalnie'].flatMap((style) => ['slowa', 'rysunek'].map((kind) => modeOf({ style, kind })));
  assert.deepEqual([...all, 'telefon'].sort(), [...MODES].sort());
});
