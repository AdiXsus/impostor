// Łączność bez własnego serwera.
// Wiadomości idą przez publiczne brokery MQTT (WebSocket), równolegle przez kilka,
// więc awaria jednego nie przerywa gry. Treść jest szyfrowana kluczem z kodu pokoju,
// a role i hasła dodatkowo kluczem konkretnego gracza. Każda wiadomość jest podpisana,
// a id gracza to skrót jego klucza, więc nikt nie może mówić w cudzym imieniu.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  { url: 'wss://public.cloud.shiftr.io/', user: 'public', pass: 'public' },
];

/* ------------------------------------------------------------ mini klient MQTT 3.1.1, QoS 0 */

const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

function packet(head, body) {
  const len = [];
  let n = body.length;
  do { let d = n % 128; n = (n / 128) | 0; if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + body.length);
  out[0] = head; out.set(len, 1); out.set(body, 1 + len.length);
  return out;
}

class Mqtt {
  constructor(broker, topics, onMessage, onStatus) {
    const { url, user, pass } = typeof broker === 'string' ? { url: broker } : broker;
    Object.assign(this, { urls: [url].flat(), user, pass, topics, onMessage, onStatus, up: false, dead: false, tries: 0 });
    this.open();
  }

  open() {
    if (this.dead) return;
    clearTimeout(this.retry);
    this.buf = new Uint8Array(0);
    let ws;
    try { ws = this.ws = new WebSocket(this.urls[this.tries % this.urls.length], 'mqtt'); } catch { return this.again(); }
    ws.binaryType = 'arraybuffer';
    this.guard = setTimeout(() => { if (!this.up) this.drop(ws); }, 15000);
    ws.onopen = () => {
      const id = 'ks' + Math.random().toString(36).slice(2, 14);
      const auth = this.user ? [...str(this.user), ...str(this.pass)] : [];
      ws.send(packet(0x10, [...str('MQTT'), 4, this.user ? 0xc2 : 2, 0, 30, ...str(id), ...auth]));
    };
    ws.onmessage = (e) => { if (ws === this.ws) this.feed(new Uint8Array(e.data)); };
    ws.onclose = ws.onerror = () => this.drop(ws);
  }

  drop(ws) {
    if (ws !== this.ws) return;
    this.ws = null;
    clearTimeout(this.guard); clearInterval(this.ping);
    try { ws.onclose = ws.onerror = null; ws.close(); } catch { /* już zamknięty */ }
    if (this.up) { this.up = false; this.onStatus(); }
    this.again();
  }

  again() {
    if (this.dead) return;
    this.retry = setTimeout(() => this.open(), Math.min(15000, 800 * 1.8 ** this.tries++) + Math.random() * 400);
  }

  kick() { if (!this.up && !this.dead) { this.tries = 0; if (!this.ws) this.open(); } }

  feed(chunk) {
    let b = chunk;
    if (this.buf.length) { b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); }
    let p = 0;
    for (;;) {
      let len = 0, mul = 1, i = p + 1, ok = false;
      while (i < b.length && i < p + 5) { const d = b[i++]; len += (d & 127) * mul; mul *= 128; if (d < 128) { ok = true; break; } }
      if (!ok || i + len > b.length) break;
      this.handle(b[p], b.subarray(i, i + len));
      p = i + len;
    }
    this.buf = b.slice(p);
  }

  handle(head, body) {
    const type = head >> 4;
    if (type === 2) {
      if (body[1] !== 0) return this.drop(this.ws);
      clearTimeout(this.guard);
      this.tries = 0;
      const subs = this.topics.flatMap((t) => [...str(t), 0]);
      this.ws.send(packet(0x82, [0, 1, ...subs]));
      this.ping = setInterval(() => this.ws?.readyState === 1 && this.ws.send(new Uint8Array([0xc0, 0])), 20000);
    } else if (type === 9) {
      this.up = true; this.onStatus(true);
    } else if (type === 3) {
      const tl = (body[0] << 8) | body[1];
      this.onMessage(dec.decode(body.subarray(2, 2 + tl)), body.slice(2 + tl + ((head & 6) ? 2 : 0)));
    }
  }

  publish(topic, payload) {
    if (!this.up || this.ws?.readyState !== 1) return false;
    const t = enc.encode(topic);
    const body = new Uint8Array(2 + t.length + payload.length);
    body[0] = t.length >> 8; body[1] = t.length & 255; body.set(t, 2); body.set(payload, 2 + t.length);
    this.ws.send(packet(0x30, body));
    return true;
  }

  close() { this.dead = true; clearTimeout(this.retry); clearTimeout(this.guard); clearInterval(this.ping); const w = this.ws; this.ws = null; try { w?.close(); } catch { /* nic */ } }
}

/* ------------------------------------------------------------ szyfrowanie */

const hex = (u8) => [...u8].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (u8) => { let s = ''; for (const x of u8) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function roomKeys(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('impostorowka/3'), iterations: 60000 }, base, 384));
  return {
    key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
    topic: 'impostorowka3/' + hex(bits.slice(32)),
  };
}

const pack = (obj) => enc.encode(JSON.stringify(obj));
const unpack = (u8) => JSON.parse(dec.decode(u8));
const glue = (...xs) => { const o = new Uint8Array(xs.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of xs) { o.set(x, i); i += x.length; } return o; };

async function seal(key, u8) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, u8));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return out;
}

async function unseal(key, u8) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, key, u8.subarray(12)));
}

const EC = { name: 'ECDH', namedCurve: 'P-256' };
const DSA = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };

/** Id gracza wynika z jego klucza, więc nie da się podać cudzego. */
export const idOf = async (pub) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(pub))).subarray(0, 8));

/** Tożsamość gracza: para kluczy i id z niej wyliczone. Trzymana w przeglądarce, dzięki niej działa powrót do pokoju. */
export async function newIdentity() {
  const kp = await crypto.subtle.generateKey(EC, true, ['deriveKey']);
  const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
  return {
    id: await idOf(pub),
    pub,
    priv: await crypto.subtle.exportKey('jwk', kp.privateKey),
  };
}

/** Skrzynka na wiadomości, które może przeczytać tylko jeden gracz, i podpis pod własnymi. */
export async function makeVault(identity) {
  const priv = await crypto.subtle.importKey('jwk', identity.priv, EC, false, ['deriveKey']);
  const { kty, crv, x, y, d } = identity.priv;
  const pen = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, DSA, false, ['sign']);
  const cache = new Map();
  const shared = (pub) => {
    if (!cache.has(pub)) {
      cache.set(pub, crypto.subtle.importKey('raw', unb64(pub), EC, false, [])
        .then((k) => crypto.subtle.deriveKey({ name: 'ECDH', public: k }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])));
    }
    return cache.get(pub);
  };
  return {
    pub: identity.pub,
    sign: async (u8) => new Uint8Array(await crypto.subtle.sign(SIG, pen, u8)),
    lock: async (pub, obj) => b64(await seal(await shared(pub), pack(obj))),
    open: async (pub, box) => unpack(await unseal(await shared(pub), unb64(box))),
  };
}

/* ------------------------------------------------------------ tajemnica rundy na dwie połówki */

const aes = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const rand = () => crypto.getRandomValues(new Uint8Array(32));
const xor = (a, b) => a.map((v, i) => v ^ b[i]);

/** Hasło i role zamykamy jednym kluczem, a klucz dzielimy: jedna połówka nie mówi nic. */
export const roundKey = rand;
export function halve(key) { const a = rand(); return [b64(a), b64(xor(a, key))]; }
export const sealRound = async (key, obj) => b64(await seal(await aes(key), pack(obj)));
export async function openRound(half1, half2, box) {
  try { return unpack(await unseal(await aes(xor(unb64(half1), unb64(half2))), unb64(box))); } catch { return null; }
}

/* ------------------------------------------------------------ sejf na tym urządzeniu */

let safeKey = null;
/** Klucz, którego przeglądarka nie pokaże nawet w narzędziach deweloperskich. */
function deviceKey() {
  return safeKey ||= new Promise((ok, no) => {
    const q = indexedDB.open('impostor', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('k');
    q.onerror = () => no(q.error);
    q.onsuccess = async () => {
      try {
        const db = q.result, get = () => new Promise((a, b) => { const r = db.transaction('k').objectStore('k').get('sejf'); r.onsuccess = () => a(r.result); r.onerror = () => b(r.error); });
        if (!await get()) {
          const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
          // add, nie put: druga karta otwarta w tej samej chwili nie nadpisze klucza
          await new Promise((a) => { const r = db.transaction('k', 'readwrite').objectStore('k').add(k, 'sejf'); r.onsuccess = a; r.onerror = (e) => { e.preventDefault(); a(); }; });
        }
        ok(await get());
      } catch (e) { no(e); }
    };
  });
}
/** Bez dostępu do sejfu po prostu nie zapisujemy tajemnic (null). */
export async function hide(obj) { try { return b64(await seal(await deviceKey(), pack(obj))); } catch { return null; } }
export async function unhide(box) { try { return unpack(await unseal(await deviceKey(), unb64(box))); } catch { return null; } }

/* ------------------------------------------------------------ kanał pokoju */

/**
 * onMessage(obj) dostaje każdą wiadomość dokładnie raz, mimo że leci przez kilka brokerów.
 * obj.f to sprawdzony nadawca, obj.k to jego klucz. Wiadomości bez dobrego podpisu przepadają.
 * Kanał "g" czyta tylko prowadzący (w górę), kanał "d" wszyscy (w dół).
 */
export async function openChannel({ code, me, vault, brokers = DEFAULT_BROKERS, onMessage, onStatus }) {
  const { key, topic } = await roomKeys(code);
  const seen = new Set();
  let queue = Promise.resolve();
  let out = Promise.resolve();
  let nr = 0;
  const run = Math.random().toString(36).slice(2, 8);
  const ctx = enc.encode(`impostor/3|${topic}|`), mine = unb64(vault.pub);
  const known = new Map();

  // Ramka: klucz nadawcy (65 bajtów), podpis (64 bajty), treść.
  const frame = async (obj) => { const b = pack(obj); return seal(key, glue(mine, await vault.sign(glue(ctx, b)), b)); };
  const read = async (payload) => {
    const u = await unseal(key, payload), pub = u.slice(0, 65), body = u.subarray(129), k = b64(pub);
    if (!known.has(k)) {
      if (known.size > 200) known.clear();
      known.set(k, { id: await idOf(k), key: await crypto.subtle.importKey('raw', pub, DSA, false, ['verify']) });
    }
    const who = known.get(k), m = unpack(body);
    if (m.f !== who.id || m.f === me || seen.has(m.m)) return null;
    if (!await crypto.subtle.verify(SIG, who.key, u.slice(65, 129), glue(ctx, body))) return null;
    m.k = k;
    return m;
  };

  const recv = (t, payload) => {
    queue = queue.then(async () => {
      let m;
      try { m = await read(payload); } catch { return; }
      if (!m) return;
      seen.add(m.m);
      if (seen.size > 3000) for (const x of seen) { seen.delete(x); if (seen.size < 2000) break; }
      try { onMessage(m); } catch (e) { console.error(e); }
    });
  };
  const links = brokers.map((u) => new Mqtt(u, [topic + '/g', topic + '/d'], recv, (up) => onStatus?.(links?.filter((l) => l.up).length ?? 0, up)));

  const wake = () => links.forEach((l) => l.kick());
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', wake);

  return {
    wake,
    /** Szyfruje wiadomość z góry, żeby dało się ją wysłać w chwili zamykania strony. */
    async prepare(dirs, obj) {
      const p = await frame({ ...obj, f: me, m: me + run + (nr++).toString(36) });
      return () => [...dirs].forEach((d) => links.forEach((l) => l.publish(`${topic}/${d}`, p)));
    },
    send(dir, obj) {
      const msg = { ...obj, f: me, m: me + run + (nr++).toString(36) };
      out = out.then(async () => {
        const p = await frame(msg);
        links.forEach((l) => l.publish(`${topic}/${dir}`, p));
      }).catch(() => {});
      return out;
    },
    close() {
      removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      out.then(() => setTimeout(() => links.forEach((l) => l.close()), 150));
    },
  };
}
