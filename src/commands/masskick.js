const { Permissions } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

module.exports = {
  name: 'masskick',
  description: 'Bulk kicks specified users from server',
  usage: 'masskick @user1 @user2 ...',

  async execute(client, message, args) {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'masskick', key, placeholders);

    if (!message.guild.me.permissions.has(Permissions.FLAGS.KICK_MEMBERS)) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_permission')}`,
        8000
      );
      return;
    }

    const users = message.mentions.members;
    if (!users.size) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_users', { user: message.member.displayName })}`,
        8000
      );
      return;
    }

    let success = 0, failed = 0;

    for (const [, member] of users) {
      try {
        await member.kick(
          await t('kick_reason', { moderator: message.member.displayName })
        );
        success++;
      } catch (error) {
        failed++;
      }
    }

    return message.channel.send(
      `${emojis.bot.succes} | ${await t('success_message', { 
        user: message.member.displayName, 
        success, 
        failed,
        error_emoji: emojis.bot.error
      })}`
    );
  },

  help: {
    name: 'masskick',
    usage: 'masskick @user1 @user2 ...',
    description: 'Bulk kicks specified users from server',
    category: 'Moderation',
    cooldown: 10,
    permissions: ['KICK_MEMBERS'],
  },
};
