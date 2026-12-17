// Tryb Discord Activity. Ładowany tylko wtedy, gdy gra działa w okienku Discorda.
// Całe połączenie ze światem idzie tam przez <id aplikacji>.discordsays.com, a prefiksy
// /b1, /b2 i /b3 muszą być ustawione w Developer Portal (Activities, URL Mappings). Opis w README.

import { DiscordSDK } from '../vendor/discord.js?v=19';

const ABC = 'ABCDEFGHJKLMNPRSTUWXYZ';

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const within = (ms, what, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what} timeout`)), ms))]);
const step = async (what, p) => { try { return await p; } catch (e) { throw new Error(`${what} ${e?.code ?? ''} ${e?.message ?? e}`.replace(/\s+/g, ' ').slice(0, 120)); } };

async function api(path, opt) {
  const r = await within(10000, 'api', fetch('https://discord.com/api' + path, opt));
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${d.error || d.message || ''}`);
  return d;
}

/**
 * Logowanie bez serwera i bez sekretu (OAuth2 z PKCE). W Developer Portal musi być włączone
 * OAuth2, Public Client. Token zostaje tylko w pamięci tej karty i nikomu go nie wysyłamy.
 */
async function login(sdk) {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  // prompt: none pokazuje okno zgody tylko za pierwszym razem
  const { code } = await step('authorize', within(120000, 'authorize', sdk.commands.authorize({
    client_id: sdk.clientId, response_type: 'code', state: '', prompt: 'none', scope: ['identify', 'guilds.members.read'],
    code_challenge: challenge, code_challenge_method: 'S256',
  })));
  const { access_token: token } = await step('token', api('/oauth2/token', {
    method: 'POST', body: new URLSearchParams({ client_id: sdk.clientId, grant_type: 'authorization_code', code, code_verifier: verifier }),
  }));
  const { user } = await step('authenticate', within(15000, 'authenticate', sdk.commands.authenticate({ access_token: token })));
  return { ...user, token };
}

export async function startDiscord() {
  const sdk = new DiscordSDK(location.hostname.split('.')[0], { disableConsoleLogOverride: true });
  await Promise.race([sdk.ready(), new Promise((r) => setTimeout(r, 8000))]);

  // Kanał ma zawsze ten sam pokój, więc po ponownym otwarciu gry wracacie do siebie.
  const seed = new TextEncoder().encode(`impostor/${sdk.channelId || sdk.instanceId}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', seed));
  const code = [0, 2, 4, 6, 8].map((i) => ABC[(h[i] * 256 + h[i + 1]) % ABC.length]).join('');

  const ws = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
  const via = (p) => [`${ws}${p}`, `${ws}/.proxy${p}`];
  let user = null;
  return {
    code,
    brokers: [{ url: via('/b1/mqtt') }, { url: via('/b2/mqtt') }, { url: via('/b3/'), user: 'public', pass: 'public' }],
    /** Gracz z konta Discord, z nickiem z tego serwera. Rzuca błąd z krótkim powodem. */
    async me() {
      user ||= await login(sdk);
      let nick = null;
      if (sdk.guildId) { // w prywatnej rozmowie nie ma serwera ani nicku serwerowego
        try { nick = (await api(`/users/@me/guilds/${sdk.guildId}/member`, { headers: { Authorization: `Bearer ${user.token}` } })).nick; } catch (e) { console.warn('nick', e); }
      }
      return {
        id: user.id,
        name: (nick || user.global_name || user.username).trim().slice(0, 20) || user.username,
        av: user.avatar ? `${user.id}/${user.avatar}` : null,
      };
    },
    invite: () => sdk.commands.openInviteDialog(),
    link: (url) => sdk.commands.openExternalLink({ url }).catch((e) => console.warn(e)),
  };
}
