const { formatCurrency } = require('../utils/helpers/formatCurrency');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');
const vipAd = require('../utils/helpers/vipAd');
const ONE_DAY = 24 * 60 * 60 * 1000;
const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.help = {
  name: 'reward',
  usage: 'reward <daily|weekly>',
  description: 'Claim daily or weekly money reward',
  category: 'Economy',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'reward', key, placeholders);
  const sub = args[0]?.toLowerCase();
  const db = client.db;

  // Bilingual subcommand support
  const isDaily = sub === 'daily';
  const isWeekly = sub === 'weekly';

  if (!sub || (!isDaily && !isWeekly)) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_invalid_subcommand')}`,
      8000
    );
    return;
  }

  const isVip = !!(await db.get(`vips.${userId}`));
  const moneyKey = `money_${userId}`;

  if (isWeekly) {
    // ── weekly ────────────────────────────────────────────────────────────
    const lastKey = `lastWeekly_${userId}`;
    const streakKey = `weeklyStreak_${userId}`;
    const now = Date.now();
    const lastWeekly = (await db.get(lastKey)) || 0;

    if (lastWeekly && now - lastWeekly < ONE_WEEK) {
      const remaining = ONE_WEEK - (now - lastWeekly);
      const days = Math.floor(remaining / ONE_DAY);
      const hours = Math.floor((remaining % ONE_DAY) / 3600000);
      const mins = Math.floor((remaining % 3600000) / 60000);
      
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('weekly_cooldown', { days, hours, mins })}`,
        8000
      );
      return;
    }

    let currentStreak = (await db.get(streakKey)) || 0;
    if (lastWeekly && now - lastWeekly > ONE_WEEK) currentStreak = 0;
    const newStreak = currentStreak + 1;

    const baseAmount = isVip
      ? Math.floor(Math.random() * 2000) + 1500
      : Math.floor(Math.random() * 1000) + 500;
    const streakBonus = isVip ? (newStreak - 1) * 500 : (newStreak - 1) * 250;
    const totalGain = baseAmount + streakBonus;

    const currentMoney = (await db.get(moneyKey)) || 0;
    const newMoney = currentMoney + totalGain;

    await db.set(moneyKey, newMoney);
    await db.set(lastKey, now);
    await db.set(streakKey, newStreak);

    const streakText =
      newStreak > 1
        ? await t('streak_weekly', { streak: newStreak, bonus: streakBonus })
        : `\n${await t('streak_new')}`;

    const messageKey = isVip ? 'weekly_vip_message' : 'weekly_message';
    const responseMsg = await t(messageKey, {
      user: message.member.displayName,
      gained: formatCurrency(totalGain),
      emoji: chooseEmoji(totalGain),
      total: formatCurrency(newMoney),
      total_emoji: chooseEmoji(newMoney),
      streak: streakText
    });

    if (!isVip) vipAd.sendAd(message);
    return message.channel.send(`${emojis.bot.succes} | ${responseMsg}`);

  } else {
    // ── daily ─────────────────────────────────────────────────────────────
    const lastKey = `lastDaily_${userId}`;
    const streakKey = `streak_${userId}`;
    const now = Date.now();
    const lastDaily = (await db.get(lastKey)) || 0;

    if (lastDaily && now - lastDaily < ONE_DAY) {
      const remaining = ONE_DAY - (now - lastDaily);
      const hours = Math.floor(remaining / 3600000);
      const mins = Math.floor((remaining % 3600000) / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('daily_cooldown', { hours, mins, secs })}`,
        8000
      );
      return;
    }

    let currentStreak = (await db.get(streakKey)) || 0;
    if (lastDaily && now - lastDaily > ONE_DAY) currentStreak = 0;
    const newStreak = currentStreak + 1;

    const baseAmount = isVip
      ? Math.floor(Math.random() * 1000) + 500
      : Math.floor(Math.random() * 500) + 100;
    const streakBonus = isVip ? newStreak * 100 : newStreak * 50;
    const totalGain = baseAmount + streakBonus;

    const currentMoney = (await db.get(moneyKey)) || 0;
    const newBalance = currentMoney + totalGain;

    await db.set(moneyKey, newBalance);
    await db.set(lastKey, now);
    await db.set(streakKey, newStreak);

    const streakMsg =
      newStreak > 1
        ? await t('streak_daily', { streak: newStreak })
        : await t('streak_new');

    const messageKey = isVip ? 'daily_vip_message' : 'daily_message';
    const responseMsg = await t(messageKey, {
      user: message.member.displayName,
      base: formatCurrency(baseAmount),
      bonus: formatCurrency(streakBonus),
      total: formatCurrency(newBalance),
      emoji: chooseEmoji(totalGain),
      total_emoji: chooseEmoji(newBalance),
      streak: streakMsg
    });

    if (!isVip) vipAd.sendAd(message);
    return message.reply(`${emojis.bot.succes} | ${responseMsg}`);
  }
};
