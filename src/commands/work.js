const { formatCurrency } = require("../utils/helpers/formatCurrency");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.help = {
  name: 'work',
  usage: 'work',
  description: 'Work to earn money',
  category: 'Economy',
  cooldown: 60,
};

exports.execute = async (client, message, args) => {
  const db = client.db;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'work', key, placeholders);

  try {
    const isVip = !!(await db.get(`vips.${userId}`));
    const amount = isVip
      ? Math.floor(Math.random() * 3000) + 2500
      : Math.floor(Math.random() * 1500) + 1000;

    const jobKeys = [
      'job_software_developer',
      'job_cashier',
      'job_courier',
      'job_graphic_designer',
      'job_video_editor',
      'job_tea_maker',
      'job_web_designer',
      'job_animator',
      'job_intern',
      'job_surveyor',
      'job_translator'
    ];
    const jobKey = jobKeys[Math.floor(Math.random() * jobKeys.length)];
    const job = await t(jobKey);

    const balanceKey = `money_${userId}`;
    await db.add(balanceKey, amount);
    const balance = await db.get(balanceKey);

    const amountEmoji = chooseEmoji(amount);
    const balanceEmoji = chooseEmoji(balance);

    if (isVip) {
      return message.reply(
        await t('success_vip', {
          user: message.member.displayName,
          job,
          amount: formatCurrency(amount),
          amountEmoji,
          balance: formatCurrency(balance),
          balanceEmoji
        })
      );
    } else {
      return message.reply(
        `${emojis.bot.succes} | ${await t('success_regular', {
          user: message.member.displayName,
          job,
          amount: formatCurrency(amount),
          amountEmoji,
          balance: formatCurrency(balance),
          balanceEmoji
        })}`
      );
    }
  } catch (err) {
    console.error("work error:", err);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic', {
        user: message.member.displayName,
        error: err?.message || 'Unknown error'
      })}`,
      8000
    );
  }
};
