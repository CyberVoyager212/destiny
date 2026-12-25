const { formatCurrency } = require('../utils/helpers/formatCurrency');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'balance',
  aliases: ['bal'],
  usage: 'balance [@user]',
  description: "Shows user's balance and rank",
  category: 'Economy',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const db = client.db;
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'balance', key, placeholders);

  const user = message.mentions.users.first() || message.author;

  try {
    const balance = await client.eco.fetchMoney(user.id);

    let balanceEmoji = emojis.money.low;
    if (balance > 100000) balanceEmoji = emojis.money.high;
    else if (balance > 10000) balanceEmoji = emojis.money.medium;

    const allEntries = await db.all();
    const moneyEntries = allEntries
      .filter((e) => e.id.startsWith('money_'))
      .map((e) => ({ id: e.id.split('_')[1], bal: Number(e.value) }));

    moneyEntries.sort((a, b) => b.bal - a.bal);
    const position = moneyEntries.findIndex((e) => e.id === user.id) + 1 || '?';

    return message.channel.send(
      `${await t('title')}\n` +
        `${await t('user_label', { userId: user.id })}\n` +
        `${await t('balance_label', { balance: formatCurrency(balance), emoji: balanceEmoji })}\n` +
        `${await t('rank_label', { position })}`,
    );
  } catch (error) {
    console.error(error);
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_generic')}`,
      8000,
    );
  }
};
