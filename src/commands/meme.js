const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const fetch = require('node-fetch');
const emojis = require('../emoji.json');

exports.help = {
  name: 'meme',
  usage: 'meme',
  description: 'Sends a random meme',
  category: 'Fun',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'meme', key, placeholders);

  try {
    const res = await fetch('https://meme-api.com/gimme');
    const meme = await res.json();

    if (!meme || !meme.url) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_meme', { user: message.member.displayName })}`, 8000);
      return;
    }

    const embed = new MessageEmbed()
      .setTitle(meme.title || 'Meme')
      .setURL(meme.postLink || '')
      .setColor('RANDOM')
      .setImage(meme.url)
      .setFooter({ text: `👍 ${meme.ups || 0} || 💬 ${meme.comment || 0}` });

    await message.channel.send({
      embeds: [embed],
    });
  } catch (error) {
    console.error('Meme fetch error:', error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_fetch', { user: message.member.displayName })}`, 8000);
  }
};
