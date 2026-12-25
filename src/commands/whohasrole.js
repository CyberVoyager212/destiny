const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

module.exports = {
  help: {
    name: 'whohasrole',
    usage: 'whohasrole @Role',
    description: 'List users with the specified role',
    category: 'Moderation',
    cooldown: 5,
    permissions: ['MANAGE_ROLES'],
  },

  async execute(client, message, args) {
    try {
      const userId = message.author.id;
      const t = async (key, placeholders = {}) => await getLang(userId, 'whohasrole', key, placeholders);
      
      if (!args.length) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_no_args', { user: message.member.displayName })}`, 8000);
        return;
      }

      const role =
        message.mentions.roles.first() ||
        message.guild.roles.cache.get(args[0]);

      if (!role) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_role_not_found', { user: message.member.displayName })}`, 8000);
        return;
      }

      const membersWithRole = message.guild.members.cache
        .filter((member) => member.roles.cache.has(role.id))
        .map((m) => `${m.user.tag} (<@${m.id}>)`);

      if (!membersWithRole.length) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_no_members', { user: message.member.displayName })}`, 8000);
        return;
      }

      const MAX_SHOW = 50;
      const listToShow = membersWithRole.slice(0, MAX_SHOW).join('\n');
      const moreCount = membersWithRole.length - MAX_SHOW;

      let description =
        listToShow +
        (moreCount > 0 ? `\n\n${await t('more_members', { count: moreCount })}` : '');
      if (description.length > 4000) {
        description = description.slice(0, 4000) + '…';
      }

      const embed = new MessageEmbed()
        .setTitle(
          `${emojis.bot.succes} | ${await t('embed_title', { role: role.name })}`,
        )
        .setDescription(description)
        .setColor('#00FF00')
        .setFooter({ text: await t('footer', { user: message.member.displayName }) })
        .setTimestamp();

      return message.channel.send({ embeds: [embed] });
    } catch (err) {
      console.error('whohasrole error:', err);
      const userId = message.author.id;
      const t = async (key, placeholders = {}) => await getLang(userId, 'whohasrole', key, placeholders);
      await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName, error: err?.message || 'Unknown error' })}`, 8000);
    }
  },
};
