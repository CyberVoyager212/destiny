const emojis = require('../emoji.json');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

module.exports = {
  help: {
    name: 'ghostmode',
    usage: 'ghostmode <time (seconds)> <message>',
    description: 'Automatically deletes sent messages after a specified time',
    category: 'Moderation',
    cooldown: 5,
    permissions: ['MANAGE_MESSAGES'],
  },

  async execute(client, message, args) {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) =>
      await getLang(userId, 'ghostmode', key, placeholders);

    try {
      let time = parseInt(args[0]);
      if (isNaN(time) || time <= 0) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_invalid_time', { user: message.member.displayName })}`,
          8000,
        );
        return;
      }

      let content = args.slice(1).join(' ');
      if (!content) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_no_message', { user: message.member.displayName })}`,
          8000,
        );
        return;
      }

      const sentMessage = await message.channel.send(content);

      setTimeout(() => {
        sentMessage.delete().catch(() => {});
      }, time * 1000);

      await message.delete().catch(() => {});

      return;
    } catch (err) {
      console.error('Ghostmode error:', err);
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
        8000,
      );
    }
  },
};
