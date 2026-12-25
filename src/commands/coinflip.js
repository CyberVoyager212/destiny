const emojis = require('../emoji.json');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.help = {
  name: 'coinflip',
  usage: 'coinflip <heads|tails|amount> [amount]',
  description: 'Bet on coin flip heads or tails',
  category: 'Economy',
  cooldown: 5,
};

exports.execute = async (client, message, args) => {
  const db = client.db;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'coinflip', key, placeholders);

  try {
    let taraf = args[0]?.toLowerCase();
    let bahisIndex = 1;

    // coinflip <amount> → random side
    if (!isNaN(taraf)) {
      bahisIndex = 0;
      taraf = Math.random() < 0.5 ? 'heads' : 'tails';
    } else if (!['yazı', 'yazi', 'heads', 'tura', 'tails'].includes(taraf)) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_side')}`, 8000);
      return;
    }

    // Normalize: yazı/yazi → heads, tura → tails
    if (['yazı', 'yazi'].includes(taraf)) taraf = 'heads';
    if (taraf === 'tura') taraf = 'tails';

    const betAmount = parseInt(args[bahisIndex]);
    if (!betAmount || betAmount <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_amount', { user: message.member.displayName })}`, 8000);
      return;
    }

    const balanceKey = `money_${userId}`;
    let balance = (await db.get(balanceKey)) || 0;
    if (balance < betAmount) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_insufficient_balance', { user: message.member.displayName, balance })}`, 8000);
      return;
    }

    const spinner = emojis.coinflip?.spinner || '🔄';
    const msg = await message.channel.send(
      `${spinner} | ${await t('flipping', { user: message.member.displayName })}`
    );

    const sonuc = Math.random() < 0.5 ? 'heads' : 'tails';
    const kazandi = sonuc === taraf;

    await new Promise((r) => setTimeout(r, 4000));

    const resultText = sonuc === 'heads' ? await t('heads') : await t('tails');

    if (kazandi) {
      balance += betAmount;
      await db.set(balanceKey, balance);
      msg.edit(
        `${emojis.bot.succes} | ${await t('win', {
          user: message.member.displayName,
          result: resultText,
          bet: betAmount,
          winnings: betAmount * 2,
          balance
        })}`
      );
    } else {
      balance -= betAmount;
      await db.set(balanceKey, balance);
      msg.edit(
        `${emojis.bot.error} | ${await t('lose', {
          user: message.member.displayName,
          result: resultText,
          bet: betAmount,
          balance
        })}`
      );
    }
  } catch (err) {
    console.error('coinflip error:', err);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`, 8000);
  }
};
