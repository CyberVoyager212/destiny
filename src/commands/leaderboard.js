const { MessageEmbed } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { QuickDB } = require("quick.db");
const { formatCurrency } = require("../utils/helpers/formatCurrency");
const db = new QuickDB();
const emojis = require("../emoji.json");

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'leaderboard', key, placeholders);
  
  try {
    const loadingMsg = await message.channel.send(
      `🔄 | ${await t('loading_message', { user: message.member.displayName })}`
    );
    setTimeout(() => loadingMsg.delete().catch(() => {}), 5000);

    await message.guild.members.fetch();
    const members = message.guild.members.cache.filter((m) => !m.user.bot);

    if (!members.size) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_members', { user: message.member.displayName })}`,
        8000
      );
      return;
    }

    let leaderboard = [];

    for (const [id, member] of members) {
      let userData = await db.get(`money_${id}`);
      if (userData === null || userData === undefined) {
        await db.set(`money_${id}`, 0);
        userData = 0;
      }
      leaderboard.push({ userId: id, money: userData });
    }

    leaderboard = leaderboard.sort((a, b) => b.money - a.money).slice(0, 10);

    if (leaderboard.length < 1) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_data', { user: message.member.displayName })}`,
        8000
      );
      return;
    }

    const unknownUserText = await t('unknown_user');

    let leaderboardDesc = leaderboard
      .map((entry, index) => {
        const user = client.users.cache.get(entry.userId);
        const username = user ? user.tag : unknownUserText;
        const emoji = chooseEmoji(entry.money);
        return `**${index + 1}.** ${username} - **${formatCurrency(entry.money)}** ${emoji}`;
      })
      .join("\n");
    if (leaderboardDesc.length > 4000) leaderboardDesc = leaderboardDesc.slice(0, 4000) + '…';

    const embed = new MessageEmbed()
      .setTitle(await t('embed_title', { guild: message.guild.name }))
      .setColor("#FFD700")
      .setThumbnail(message.guild.iconURL({ dynamic: true }))
      .setFooter({ text: await t('embed_footer', { count: leaderboard.length }) })
      .setTimestamp()
      .setDescription(leaderboardDesc);

    await message.channel.send({
      content: `${emojis.bot.succes} | ${await t('success_message', { user: message.member.displayName })}`,
      embeds: [embed],
    });
  } catch (error) {
    console.error("Leaderboard error:", error);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
      8000
    );
  }
};

exports.help = {
  name: 'leaderboard',
  usage: 'leaderboard',
  description: 'Shows money leaderboard rankings',
  category: 'Economy',
  cooldown: 20,
};
