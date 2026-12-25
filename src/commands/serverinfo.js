const { MessageEmbed } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");

exports.help = {
  name: 'serverinfo',
  usage: 'serverinfo',
  description: 'Display server basic information',
  category: 'Moderation',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'serverinfo', key, placeholders);
  
  try {
    if (!message.guild) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_not_guild', { user: message.member.displayName })}`, 8000);
      return;
    }

    const owner = await message.guild.fetchOwner().catch(() => null);
    if (!owner) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_owner', { user: message.member.displayName })}`, 8000);
      return;
    }

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} | ${await t('embed_title', { guild: message.guild.name })}`)
      .setThumbnail(message.guild.iconURL({ dynamic: true }))
      .addFields(
        { name: await t('field_id'), value: message.guild.id, inline: true },
        { name: await t('field_owner'), value: `<@${owner.id}>`, inline: true },
        { name: await t('field_members'), value: `${message.guild.memberCount}`, inline: true },
        { name: await t('field_created'), value: message.guild.createdAt.toLocaleDateString("en-US"), inline: true },
        { name: await t('field_roles'), value: `${message.guild.roles.cache.size}`, inline: true },
        { name: await t('field_boost'), value: `${message.guild.premiumSubscriptionCount}`, inline: true }
      )
      .setColor("BLUE")
      .setTimestamp();


    message.channel.send({ embeds: [embed] }).catch(async () => {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_send_embed', { user: message.member.displayName })}`, 8000);
    });
  } catch (err) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName, error: err.message })}`, 8000);
  }
};
