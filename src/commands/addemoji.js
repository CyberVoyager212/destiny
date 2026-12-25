const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang, formatText } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'addemoji',
  aliases: [],
  usage: 'addemoji <emoji/link> [name]',
  description: 'Adds a custom emoji to the server.',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_EMOJIS_AND_STICKERS'],
};

exports.execute = async (bot, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => {
    return await getLang(userId, 'addemoji', key, placeholders);
  };

  const emojiInput = args[0];
  if (!emojiInput) {
    await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_no_emoji')}`, 8000);
    return;
  }

  let link = '';
  let name = '';

  if (emojiInput.startsWith('http://') || emojiInput.startsWith('https://')) {
    link = emojiInput;
    name = args.slice(1).join(' ');

    if (!name) {
      await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_no_name')}`, 8000);
      return;
    }
  } else {
    const { Util } = require('discord.js');
    const customemoji = Util.parseEmoji(emojiInput);

    if (customemoji?.id) {
      link = `https://cdn.discordapp.com/emojis/${customemoji.id}.${customemoji.animated ? 'gif' : 'png'}`;
      name = args.slice(1).join(' ') || customemoji.name;
    } else {
      await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_invalid')}`, 8000);
      return;
    }
  }

  try {
    const newEmoji = await message.guild.emojis.create(link, name);
    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('success_title')}`)
      .setColor('RANDOM')
      .setDescription(
        `${emojis.bot.succes} | **${message.member.displayName}**, ${await t('success_description', { name: newEmoji.name, link })}`
      );

    return message.channel.send({ embeds: [embed] });
  } catch (error) {
    console.error('addemoji error:', error);
    await errorReply(message, `${emojis.bot.error} | **${message.member.displayName}**, ${await t('error_failed')}`, 8000);
  }
};
