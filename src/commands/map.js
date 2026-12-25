const { MessageAttachment } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const fetch = require('node-fetch');
const emojis = require('../emoji.json');

exports.help = {
  name: 'map',
  usage: 'map <location>',
  description: 'Sends map image of specified location via DM',
  category: 'Tools',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'map', key, placeholders);
  const location = args.join(' ');

  if (!location) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_no_location', { user: message.member.displayName })}`,
      8000
    );
    return;
  }

  const site = `https://www.openstreetmap.org/search?query=${encodeURIComponent(location)}`;
  const imgUrl = `https://image.thum.io/get/width/1920/crop/675/noanimate/${site}`;

  const notif = await message.channel.send(
    await t('loading_message', { user: message.member.displayName })
  );

  try {
    const res = await fetch(imgUrl);
    const buffer = await res.buffer();

    if (!buffer || buffer.length < 100) {
      await notif.delete().catch(() => {});
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_map', { user: message.member.displayName })}`,
        8000
      );
      return;
    }

    const attachment = new MessageAttachment(buffer, `${location}.png`);

    await message.author.send({
      content: `${emojis.bot.succes} | ${await t('dm_map_message', { location })}`,
      files: [attachment],
    });

    await notif.edit(
      `${emojis.bot.succes} | ${await t('success_sent', { user: message.member.displayName })}`
    );
    
    setTimeout(() => {
      message.delete().catch(() => {});
      notif.delete().catch(() => {});
    }, 5000);
  } catch (err) {
    console.error('Map command error:', err);
    await notif.delete().catch(() => {});
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_dm_closed', { user: message.member.displayName })}`,
      8000
    );
  }
};