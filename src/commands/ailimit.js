const { MessageEmbed } = require('discord.js');
const { getUserLang, getLang, formatText } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');
const aiHelper = require('../utils/helpers/aiHelper');

const activeMenus = new Map();

exports.help = {
  name: 'ai',
  aliases: ['token'],
  usage: 'ai',
  description: 'Shows remaining AI token rights and refresh time.',
  category: 'AI',
  cooldown: 5,
};

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const aiEmoji = emojis.money?.AI || '<:aidestiniex:1514989235893960745>';

  const t = async (key, placeholders = {}) => {
    return await getLang(userId, 'ai-limit', key, placeholders);
  };

  if (activeMenus.has(userId)) {
    const oldMenu = activeMenus.get(userId);

    if (oldMenu.interval) clearInterval(oldMenu.interval);
    if (oldMenu.timeout) clearTimeout(oldMenu.timeout);

    try {
      if (oldMenu.message) await oldMenu.message.delete().catch(() => {});
      if (oldMenu.commandMessage) await oldMenu.commandMessage.delete().catch(() => {});
    } catch (err) {}

    activeMenus.delete(userId);
  }

  const tokenInfo = await aiHelper.getTokenStatus(userId);
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);

  const buildEmbed = async (info) => {
    return new MessageEmbed()
      .setTitle(`${emojis.bot.succes} | ${await t('embed_title')}`)
      .setDescription(
        `**${await t('embed_tokens')}:** ${info.tokens} ${aiEmoji}\n` +
        `**${await t('embed_max_tokens')}:** ${info.maxTokens} ${aiEmoji}\n` +
        `**${await t('embed_minute_usage')}:** ${info.minuteUsage} / ${info.minuteLimit}\n` +
        `**${await t('embed_daily_usage')}:** ${info.dailyUsage} / ${info.dailyLimit}\n\n` +
        `${info.isVip ? await t('embed_vip') : await t('embed_normal')}\n\n` +
        `> ${await t('embed_menu_delete', { timestamp: deleteTimestamp })}`
      )
      .addField(
        await t('field_next_token'),
        info.tokens >= info.maxTokens
          ? await t('field_full_capacity')
          : `<t:${Math.floor((Date.now() + info.nextTokenSec * 1000) / 1000)}:R>`,
        true
      )
      .setColor('#00FFAA')
      .setTimestamp();
  };

  const embed = await buildEmbed(tokenInfo);
  const menuMsg = await message.channel.send({ embeds: [embed] });

  const updateInterval = setInterval(async () => {
    try {
      const updatedInfo = await aiHelper.getTokenStatus(userId);
      const updatedEmbed = await buildEmbed(updatedInfo);
      await menuMsg.edit({ embeds: [updatedEmbed] });
    } catch (err) {
      clearInterval(updateInterval);
      activeMenus.delete(userId);
    }
  }, 5000);

  const deleteTimeout = setTimeout(() => {
    clearInterval(updateInterval);
    activeMenus.delete(userId);
    message.delete().catch(() => {});
    menuMsg.delete().catch(() => {});
  }, 5 * 60 * 1000);

  activeMenus.set(userId, {
    message: menuMsg,
    commandMessage: message,
    interval: updateInterval,
    timeout: deleteTimeout,
  });
};
