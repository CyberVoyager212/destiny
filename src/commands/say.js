const emojis = require('../emoji.json');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

exports.help = {
  name: 'say',
  usage: 'say <message>',
  description: 'Broadcast specified message to the server',
  category: 'Bot',
  cooldown: 5,
  permissions: ['ADMINISTRATOR'],
};

exports.execute = async (client, message, args) => {
  try {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) =>
      await getLang(userId, 'say', key, placeholders);

    let rawText = message.content.replace(/^\s*\S+/, '');
    if (rawText.startsWith(' ')) rawText = rawText.slice(1);

    if (!rawText || rawText.length === 0) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_message', { user: message.member.displayName })}`,
        8000,
      );
      return;
    }

    let sayMessage = rawText.replace(/\((\d+)\)/g, (match, emojiID) => {
      if (!message.guild) return match;
      const emoji = message.guild.emojis.cache.get(emojiID);
      return emoji ? emoji.toString() : match;
    });
    if (sayMessage.length > 2000) sayMessage = sayMessage.slice(0, 2000) + '…';

    try {
      await message.delete();
    } catch (err) {
      console.warn('Mesaj silinemedi:', err?.message ?? err);
    }

    await message.channel.send({
      content: sayMessage,
      allowedMentions: { parse: ['users', 'roles', 'everyone'] },
    });

    return;
  } catch (error) {
    console.error('say komutunda hata:', error);
    const userId = message.author.id;
    const t = async (key, placeholders = {}) =>
      await getLang(userId, 'say', key, placeholders);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
      8000,
    );
  }
};
