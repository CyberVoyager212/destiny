const { Permissions } = require('discord.js');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { errorReply } = require('../utils/helpers/errorReply');
const emojis = require("../emoji.json");

module.exports.help = {
  name: 'nuke',
  usage: 'nuke',
  description: 'Deletes all messages and resets the channel',
  category: 'Moderation',
  cooldown: 10,
  permissions: ['MANAGE_CHANNELS'],
};

module.exports.execute = async (bot, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'nuke', key, placeholders);
  
  let channel = message.channel;

  if (!message.member.permissions.has(Permissions.FLAGS.MANAGE_CHANNELS)) {
    return errorReply(
      message,
      `${emojis.bot.error} | You need the **Manage Channels** permission to use this command.`,
      8000
    );
  }

  try {
    const msg = await message.channel.send(
      `⏱ | ${await t('loading_message', { user: message.member.displayName })}`
    );

    const newChannel = await channel.clone();
    await channel.delete();

    await bot.db.set(`nuked_${newChannel.id}`, {
      nukedBy: message.author.id,
      nukedAt: Date.now(),
    });

    await newChannel.send(
      `${emojis.bot.succes} | ${await t('success_message', { username: message.author.username })}`
    );
  } catch (err) {
    console.error("Nuke command error:", err);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
      8000
    );
  }
};
