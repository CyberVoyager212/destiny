const { formatCurrency } = require("../utils/helpers/formatCurrency");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");
const vipAd = require("../utils/helpers/vipAd");

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'beg', key, placeholders);

  try {
    const isVip = !!(await client.db.get(`vips.${userId}`));

    const amount = isVip
      ? Math.floor(Math.random() * 200) + 100
      : Math.floor(Math.random() * 41) + 10;
    let money = (await client.db.get(`money_${userId}`)) || 0;
    money += amount;
    await client.db.set(`money_${userId}`, money);

    const users = [
      "PewDiePie",
      "T-Series",
      "Sans",
      "Zero",
      "Ninja",
      "Jacksepticeye",
      "Markiplier",
      "Dream",
      "Pokimane",
      "Ariana Grande",
    ];
    const randomUser = users[Math.floor(Math.random() * users.length)];
    const emoji = chooseEmoji(money);

    if (isVip) {
      return message.reply(
        await t('success_vip', {
          user: randomUser,
          amount: formatCurrency(amount),
          total: formatCurrency(money),
          emoji
        })
      );
    } else {
      vipAd.sendAd(message);
      return message.reply(
        `${emojis.bot.succes} | ${await t('success_normal', {
          user: randomUser,
          amount: formatCurrency(amount),
          total: formatCurrency(money),
          emoji
        })}`
      );
    }
  } catch (error) {
    console.error("beg command error:", error);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
  }
};

exports.help = {
  name: 'beg',
  usage: 'beg',
  description: 'Used to beg for money',
  category: 'Economy',
  cooldown: 300,
};
