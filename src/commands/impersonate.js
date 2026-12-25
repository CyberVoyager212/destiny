const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'impersonate', key, placeholders);

  try {
    const targetUser = message.mentions?.members?.first();
    if (!targetUser) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_user', { user: message.member.displayName })}`, 8000);
      return;
    }

    const mentionString = targetUser.toString();
    const mentionIndex = message.content.indexOf(mentionString);
    let rawText =
      mentionIndex !== -1
        ? message.content.slice(mentionIndex + mentionString.length)
        : message.content.replace(/^\s*\S+\s+\S+/, '');

    const text = rawText.replace(/^\s*/, '');
    if (!text || text.length === 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_message', { user: message.member.displayName })}`, 8000);
      return;
    }

    try {
      await message.delete();
    } catch {}

    const webhooks = await message.channel.fetchWebhooks();
    let webhook = webhooks.find((wh) => wh.name === 'Webhook');
    if (!webhook) {
      webhook = await message.channel.createWebhook('Webhook', {
        avatar: client.user.displayAvatarURL(),
      });
    }

    const displayName = targetUser.displayName || targetUser.user.username;

    await webhook.send({
      content: text,
      username: displayName,
      avatarURL: targetUser.user.displayAvatarURL({ dynamic: true }),
      allowedMentions: { parse: [] },
    });
  } catch (error) {
    console.error('Impersonate command error:', error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`, 8000);
  }
};

exports.help = {
  name: 'impersonate',
  usage: 'impersonate @user message',
  description: 'Sends a message on behalf of the specified user',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['ADMINISTRATOR'],
};
