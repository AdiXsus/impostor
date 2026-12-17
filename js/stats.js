// Licznik: ile osób uruchomiło grę i ile rund zagrano. Wysyła tylko „+1” do nazwanego licznika
// (abacus.jasoncameron.dev), bez nicków, identyfikatorów i haseł. Wyniki: statystyki.html.

export const API = 'https://abacus.jasoncameron.dev';
export const SPACE = 'impostor-adixsus';
export const SINCE = '2026-12-17';

/** Dzień według czasu w Polsce, żeby wszyscy gracze liczyli się do tego samego. */
export const day = (t = Date.now()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(t);

const host = globalThis.location?.hostname || '';
const discord = /\.discordsays\.(com|localhost)$/.test(host);
// Discord przepuszcza tylko adresy z URL Mappings: /stat prowadzi do licznika.
const base = discord ? '/stat' : host === 'adixsus.github.io' ? API : globalThis.statTest || null;
const from = discord ? 'd' : 'w';

const KEY = 'ks:licznik';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (x) => { try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* prywatne okno */ } };

/** Własny wybór gracza jest najważniejszy. Bez niego szanujemy ustawienie „nie śledź” w przeglądarce. */
export function counting() {
  const x = load();
  if (x.nie) return false;
  return !!x.tak || (!globalThis.navigator?.globalPrivacyControl && globalThis.navigator?.doNotTrack !== '1');
}
export function setCounting(v) { save({ ...load(), nie: v ? undefined : 1, tak: v ? 1 : undefined }); }

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** Dodaje 1. Na Discordzie wszyscy wychodzą przez wspólne adresy, więc rozkładamy to w czasie i ponawiamy. */
async function hit(key, spread = 1500) {
  for (let i = 0; i < 3; i++) {
    await nap(Math.random() * spread + i * 4000);
    try {
      const r = await fetch(`${base}/hit/${SPACE}/${key}`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', keepalive: true });
      if (r.ok) return Number.isFinite((await r.json()).value);
      if (r.status !== 429 && r.status < 500) return false; // np. brak wpisu /stat w Developer Portal
    } catch { /* bez sieci albo nie ta odpowiedź */ }
  }
  return false;
}

/** Uruchomienie gry, a przy pierwszym danego dnia i w ogóle pierwszym także osoba. */
export async function countStart() {
  if (!base || !counting()) return;
  const d = day();
  if (!discord) { // odświeżenie strony to nie nowe uruchomienie
    try { if (sessionStorage.getItem(KEY) === d) return; sessionStorage.setItem(KEY, d); } catch { /* nic */ }
  }
  hit(`start-${from}-${d}`); hit(`start-${from}`, 6000);
  if (load().d !== d && await hit(`osoba-${from}-${d}`) && counting()) save({ ...load(), d });
  if (!load().n && await hit(`nowa-${from}`) && counting()) save({ ...load(), n: 1 });
}

/** Tryby gry: rozmowa na głos albo pisanie, słowa albo rysowanie, i gra na jednym telefonie. */
export const MODES = ['glos-slowa', 'pisanie-slowa', 'glos-rysunek', 'pisanie-rysunek', 'telefon'];
export const modeOf = (c) => `${c.style === 'blisko' ? 'glos' : 'pisanie'}-${c.kind === 'rysunek' ? 'rysunek' : 'slowa'}`;

/** Rozegrana runda. Zgłasza ją tylko przeglądarka, która prowadzi pokój. */
export function countRound(mode) {
  if (!base || !counting()) return;
  hit(`runda-${from}-${day()}`); hit(`runda-${from}`, 6000); hit(`tryb-${from}-${mode}`, 6000);
}
