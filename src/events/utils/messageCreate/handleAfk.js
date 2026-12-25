const ms = require('ms');
const emojis = require('../../../emoji.json');
const { getEventLang } = require('../eventLang');

module.exports = async (client, message) => {
  const db = client.db;
  const userId = message.author.id;

  const userAfkKey = `afk_${userId}`;
  const afkData = await db.get(userAfkKey);
  if (afkData) {
    await db.delete(userAfkKey);
    const elapsed = Date.now() - afkData.start;
    const timeStr = ms(elapsed, { long: true });
    const msgText = await getEventLang(userId, 'afk_removed', {
      emoji: emojis.bot.succes,
      time: timeStr,
    });
    const afkReply = await message
      .reply(msgText)
      .catch(() => null);
    if (afkReply) {
      setTimeout(() => {
        afkReply.delete().catch(() => {});
      }, 8000);
    }
  }

  if (message.mentions.users.size) {
    for (const [, user] of message.mentions.users) {
      if (user.bot) continue;
      const data = await db.get(`afk_${user.id}`);
      if (data) {
        const defaultReason = await getEventLang(userId, 'reason_unspecified');
        const msgText = await getEventLang(userId, 'user_is_afk', {
          emoji: emojis.bot.error,
          userId: user.id,
          reason: data.reason || defaultReason,
        });
        await message.channel
          .send(msgText)
          .catch(() => {});
      }
    }
  }

  return false;
};
