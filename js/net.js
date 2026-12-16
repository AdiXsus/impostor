// Łączność bez własnego serwera.
// Wiadomości idą przez publiczne brokery MQTT (WebSocket), równolegle przez kilka,
// więc awaria jednego nie przerywa gry. Treść jest szyfrowana kluczem z kodu pokoju,
// a role i hasła dodatkowo kluczem konkretnego gracza.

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
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('impostorowka/2'), iterations: 60000 }, base, 384));
  return {
    key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']),
    topic: 'impostorowka2/' + hex(bits.slice(32)),
  };
}

async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return out;
}

async function unseal(key, u8) {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, key, u8.subarray(12))));
}

const EC = { name: 'ECDH', namedCurve: 'P-256' };

/** Tożsamość gracza: losowe id i para kluczy. Trzymana w przeglądarce, dzięki niej działa powrót do pokoju. */
export async function newIdentity() {
  const kp = await crypto.subtle.generateKey(EC, true, ['deriveKey']);
  return {
    id: hex(crypto.getRandomValues(new Uint8Array(5))),
    pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))),
    priv: await crypto.subtle.exportKey('jwk', kp.privateKey),
  };
}

/** Skrzynka na wiadomości, które może przeczytać tylko jeden gracz. */
export async function makeVault(identity) {
  const priv = await crypto.subtle.importKey('jwk', identity.priv, EC, false, ['deriveKey']);
  const cache = new Map();
  const shared = (pub) => {
    if (!cache.has(pub)) {
      cache.set(pub, crypto.subtle.importKey('raw', unb64(pub), EC, false, [])
        .then((k) => crypto.subtle.deriveKey({ name: 'ECDH', public: k }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])));
    }
    return cache.get(pub);
  };
  return {
    lock: async (pub, obj) => b64(await seal(await shared(pub), obj)),
    open: async (pub, box) => unseal(await shared(pub), unb64(box)),
  };
}

/* ------------------------------------------------------------ kanał pokoju */

/**
 * onMessage(obj) dostaje każdą wiadomość dokładnie raz, mimo że leci przez kilka brokerów.
 * Kanał "g" czyta tylko prowadzący (w górę), kanał "d" wszyscy (w dół).
 */
export async function openChannel({ code, me, brokers = DEFAULT_BROKERS, onMessage, onStatus }) {
  const { key, topic } = await roomKeys(code);
  const seen = new Set();
  let queue = Promise.resolve();
  let out = Promise.resolve();
  let nr = 0;
  const run = Math.random().toString(36).slice(2, 8);

  const recv = (t, payload) => {
    queue = queue.then(async () => {
      let m;
      try { m = await unseal(key, payload); } catch { return; }
      if (!m || m.f === me || seen.has(m.m)) return;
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
      const p = await seal(key, { ...obj, f: me, m: me + run + (nr++).toString(36) });
      return () => [...dirs].forEach((d) => links.forEach((l) => l.publish(`${topic}/${d}`, p)));
    },
    send(dir, obj) {
      const msg = { ...obj, f: me, m: me + run + (nr++).toString(36) };
      out = out.then(async () => {
        const p = await seal(key, msg);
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
