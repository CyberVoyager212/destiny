const cacheInvites = require('./utils/ready/cacheInvites');
const autoVC = require('./utils/ready/autoVC');
const statusManager = require('./utils/ready/statusManager');
const reminderChecker = require('./utils/ready/reminderChecker');

module.exports = async (client) => {
  await cacheInvites(client);
  await autoVC(client);
  await statusManager(client);
  await reminderChecker(client);

  console.log(
    `[Ready] ${client.user.tag} is ready. Connected to ${client.guilds.cache.size} guilds.`,
  );

  // Restart sonrası: DB'deki mesaj ID'lerini sil
  const pending = await client.db
    .get('restart_pending_delete')
    .catch(() => null);
  if (
    pending &&
    pending.channelId &&
    pending.userMessageId &&
    pending.botMessageId
  ) {
    await client.db.delete('restart_pending_delete').catch(() => {});
    setTimeout(async () => {
      try {
        const guild = client.guilds.cache.get(pending.guildId);
        const channel = guild?.channels.cache.get(pending.channelId);
        if (channel) {
          const userMsg = await channel.messages
            .fetch(pending.userMessageId)
            .catch(() => null);
          const botMsg = await channel.messages
            .fetch(pending.botMessageId)
            .catch(() => null);
          userMsg?.delete().catch(() => {});
          botMsg?.delete().catch(() => {});
        }
      } catch {}
    }, 8000);
  }
};

