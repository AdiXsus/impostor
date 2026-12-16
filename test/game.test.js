import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/game.js';

function room(n, cfg = {}) {
  const S = G.newRoom('ABCDE', 'p0', { ...G.DEFAULT_CFG, ...cfg }, 0);
  for (let i = 0; i < n; i++) assert.equal(G.join(S, { id: 'p' + i, name: 'G' + i, pub: 'k' + i }, 0), null);
  return S;
}
const ids = (S) => S.r.order;
const ready = (S, t = 1) => ids(S).forEach((id) => G.act(S, id, { t: 'gotowe' }, t));
const alive = (S, t) => S.ps.forEach((p) => { p.seen = t; });

test('pełna runda na odległość', () => {
  const S = room(5);
  G.act(S, 'p0', { t: 'start' }, 1); assert.equal(S.phase, 'karty');
  assert.equal(S.sec.imps.length, 1);
  ready(S); assert.equal(S.phase, 'kolejka');
  for (let i = 0; i < 10; i++) { assert.ok(!G.act(S, ids(S).find((x) => x !== G.turnOf(S.r)), { t: 'slowo', v: 'x', i }, 2)); assert.ok(G.act(S, G.turnOf(S.r), { t: 'slowo', v: 'abc' + i, i }, 2)); }
  assert.equal(S.phase, 'rozmowa');
  ['p0', 'p1', 'p2'].forEach((p) => G.act(S, p, { t: 'skip' }, 3)); assert.equal(S.phase, 'glosowanie');
  const imp = S.sec.imps[0], other = ids(S).find((x) => x !== imp);
  ids(S).forEach((p) => G.act(S, p, { t: 'glos', v: p === imp ? other : imp }, 4));
  assert.equal(S.phase, 'ostatnia');
  G.act(S, imp, { t: 'zgaduje', v: 'na pewno nie to' }, 5);
  assert.equal(S.phase, 'wynik'); assert.equal(S.r.out.how, 'zlapany');
  assert.equal(S.ps.find((p) => p.id === imp).score, 0); assert.equal(S.ps.find((p) => p.id === other).score, 2);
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
    ids(S).forEach((p) => G.act(S, p, { t: 'glos', v: i % 2 ? 'nikt' : ids(S).find((x) => x !== p) }, 3));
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
  const S = room(3, { kind: 'rysunek', laps: 1 }); G.act(S, 'p0', { t: 'start' }, 1); ready(S); assert.equal(S.phase, 'rysowanie');
  G.act(S, G.turnOf(S.r), { t: 'rysunek', i: 0, v: [[1, 2, 5000, -4], Array(9000).fill(7)] }, 2);
  assert.deepEqual(S.ink[0][0], [1, 2, 1000, 0]); assert.ok(S.ink[0][1].length <= 1400);
});
