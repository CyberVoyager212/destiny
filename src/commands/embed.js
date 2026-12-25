const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

module.exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'embed', key, placeholders);

  try {
    const channelMention = message.mentions.channels.first();
    if (!channelMention) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_channel', { user: message.member.displayName })}`, 8000);
      return;
    }

    const filter = (m) => m.author.id === message.author.id;

    const questionMsg1 = await message.channel.send(
      `${emojis.bot.succes} | ${await t('question_title', { user: message.member.displayName })}`,
    );
    const titleMsg = await message.channel.awaitMessages({
      filter,
      max: 1,
      time: 30000,
      errors: ['time'],
    });
    const title = titleMsg.first().content;
    
    const cancelWords = ['iptal', 'cancel'];
    if (cancelWords.includes(title.toLowerCase())) {
      const cancelMsg = await message.channel.send(`${emojis.bot.error} | ${await t('info_cancelled')}`);
      setTimeout(() => {
        message.delete().catch(() => {});
        questionMsg1.delete().catch(() => {});
        titleMsg.first().delete().catch(() => {});
        cancelMsg.delete().catch(() => {});
      }, 8000);
      return;
    }

    const questionMsg2 = await message.channel.send(
      `${emojis.bot.succes} | ${await t('question_description', { user: message.member.displayName })}`,
    );
    const descMsg = await message.channel.awaitMessages({
      filter,
      max: 1,
      time: 30000,
      errors: ['time'],
    });
    const description = descMsg.first().content;
    if (cancelWords.includes(description.toLowerCase())) {
      const cancelMsg = await message.channel.send(`${emojis.bot.error} | ${await t('info_cancelled')}`);
      setTimeout(() => {
        message.delete().catch(() => {});
        questionMsg1.delete().catch(() => {});
        titleMsg.first().delete().catch(() => {});
        questionMsg2.delete().catch(() => {});
        descMsg.first().delete().catch(() => {});
        cancelMsg.delete().catch(() => {});
      }, 8000);
      return;
    }

    const randomColor = `#${Math.floor(Math.random() * 0xffffff)
      .toString(16)
      .padStart(6, '0')}`;

    const embedTitle = title.length > 256 ? title.slice(0, 256) : title;
    const embedDesc = description.length > 4096 ? description.slice(0, 4096) : description;

    const embed = new MessageEmbed()
      .setTitle(embedTitle)
      .setDescription(embedDesc)
      .setColor(randomColor)
      .setFooter({
        text: await t('embed_footer', { user: message.member.displayName }),
        iconURL: message.author.displayAvatarURL({ dynamic: true }),
      })
      .setTimestamp();

    await channelMention.send({ embeds: [embed] });
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success_sent', { user: message.member.displayName, channel: channelMention })}`,
    );
    
    setTimeout(() => {
      message.delete().catch(() => {});
      questionMsg1.delete().catch(() => {});
      titleMsg.first().delete().catch(() => {});
      questionMsg2.delete().catch(() => {});
      descMsg.first().delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  } catch (err) {
    console.error('Embed command error:', err);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`, 8000);
  }
};

module.exports.help = {
  name: 'embed',
  usage: 'embed #channel',
  description: 'Creates an embed message in the specified channel',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_MESSAGES'],
};
