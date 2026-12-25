const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'announcement',
  usage: 'announcement <message>',
  description: 'Sends announcement message to all members via DM with header in their preferred language',
  category: 'Moderation',
  cooldown: 10,
  permissions: ['ADMINISTRATOR'],
};

exports.execute = async (client, message, args) => {
  const senderId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(senderId, 'announcement', key, placeholders);

  try {
    const announcement = args.join(' ');
    if (!announcement) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_message', { user: message.member.displayName })}`, 8000);
      return;
    }

    const members = await message.guild.members.fetch({ withPresences: false });
    let successCount = 0;
    let failCount = 0;

    for (const member of members.values()) {
      if (!member.user.bot) {
        try {
          const dmTitle = await getLang(member.user.id, 'announcement', 'dm_title');
          const sent = await member.send(`${dmTitle}\n\n${announcement}`).then(() => true).catch(() => false);
          if (sent) successCount++;
          else failCount++;
        } catch {
          failCount++;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('embed_title')}`)
      .setColor('GREEN')
      .setDescription(
        `${emojis.bot.succes} ${await t('success_sent', { count: successCount })}\n${emojis.bot.error} ${await t('error_failed', { count: failCount })}`,
      )
      .setFooter({ text: await t('embed_footer', { sender: message.member.displayName }) });

    const resultMsg = await message.channel.send({ embeds: [embed] });
    setTimeout(() => {
      message.delete().catch(() => {});
      resultMsg.delete().catch(() => {});
    }, 8000);
  } catch (error) {
    console.error('Announcement sending error:', error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_send', { user: message.member.displayName })}`, 8000);
  }
};


