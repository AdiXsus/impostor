// Tryb Discord Activity. Ładowany tylko wtedy, gdy gra działa w okienku Discorda.
// Całe połączenie ze światem idzie tam przez <id aplikacji>.discordsays.com, a prefiksy
// /b1, /b2 i /b3 muszą być ustawione w Developer Portal (Activities, URL Mappings). Opis w README.

import { DiscordSDK } from '../vendor/discord.js?v=10';

const ABC = 'ABCDEFGHJKLMNPRSTUWXYZ';

export async function startDiscord() {
  const sdk = new DiscordSDK(location.hostname.split('.')[0], { disableConsoleLogOverride: true });
  await Promise.race([sdk.ready(), new Promise((r) => setTimeout(r, 8000))]);

  // Kanał ma zawsze ten sam pokój, więc po ponownym otwarciu gry wracacie do siebie.
  const seed = new TextEncoder().encode(`impostor/${sdk.channelId || sdk.instanceId}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', seed));
  const code = [0, 2, 4, 6, 8].map((i) => ABC[(h[i] * 256 + h[i + 1]) % ABC.length]).join('');

  const ws = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
  const via = (p) => [`${ws}${p}`, `${ws}/.proxy${p}`];
  return {
    code,
    brokers: [{ url: via('/b1/mqtt') }, { url: via('/b2/mqtt') }, { url: via('/b3/'), user: 'public', pass: 'public' }],
    async people() {
      try {
        const { participants } = await Promise.race([sdk.commands.getActivityInstanceConnectedParticipants(), new Promise((_, no) => setTimeout(no, 4000))]);
        return participants.filter((p) => !p.bot).map((p) => ({
          id: p.id,
          // Najpierw nick z tego serwera, potem nazwa wyświetlana, na końcu nazwa konta.
          name: (p.nickname || p.global_name || p.username).trim().slice(0, 20),
          av: p.avatar ? `${p.id}/${p.avatar}` : null,
        })).filter((p) => p.name);
      } catch { return []; }
    },
    invite: () => sdk.commands.openInviteDialog(),
  };
}
