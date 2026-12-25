const moment = require('moment-timezone');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { formatCurrency } = require('../utils/helpers/formatCurrency');
const emojis = require('../emoji.json');
const vipAd = require('../utils/helpers/vipAd');

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.help = {
  name: 'loan',
  usage: 'loan borrow <amount> | loan pay <amount> | loan status',
  description: 'Borrow, repay, or view current loan status',
  category: 'Economy',
  cooldown: 15,
};

exports.execute = async (client, message, args) => {
  const sub = args[0]?.toLowerCase();
  const userId = message.author.id;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) => await getLang(userId, 'loan', key, placeholders);

  // ── borrow ────────────────────────────────────────────────────────────────
  if (sub === 'borrow') {
    if (!args[1] || isNaN(args[1]) || parseInt(args[1]) <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('borrow_invalid_amount')}`, 8000);
      return;
    }

    const borrowAmount = parseInt(args[1]);
    const isVip = !!(await client.db.get(`vips.${userId}`));
    const userCredit = (await client.db.get(`credit_${userId}`)) || 100;
    const existingLoan = (await client.db.get(`loan_${userId}`)) || { amount: 0, time: null };

    if (existingLoan.amount > 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('borrow_existing_loan')}`, 8000);
      return;
    }

    const maxLoan = isVip ? userCredit * 2000 : userCredit * 1000;
    if (borrowAmount > maxLoan) {
      await errorReply(message, `${emojis.bot.error} | ${await t('borrow_max_exceeded', {
        max: formatCurrency(maxLoan),
        emoji: chooseEmoji(maxLoan)
      })}`, 8000);
      return;
    }

    await client.db.set(`loan_${userId}`, {
      amount: borrowAmount,
      time: moment().tz('Europe/Istanbul').format(),
    });
    await client.eco.addMoney(userId, borrowAmount);

    let creditScore = userCredit;
    if (isVip) {
      if (borrowAmount >= 100000) creditScore -= 2;
      else if (borrowAmount >= 50000) creditScore -= 1;
    } else {
      if (borrowAmount >= 100000) creditScore -= 10;
      else if (borrowAmount >= 50000) creditScore -= 5;
    }
    await client.db.set(`credit_${userId}`, creditScore);

    if (isVip) {
      return message.reply(
        await t('borrow_success_vip', {
          amount: formatCurrency(borrowAmount),
          emoji: chooseEmoji(borrowAmount),
          credit: creditScore
        })
      );
    } else {
      vipAd.sendAd(message);
      return message.reply(
        `${emojis.bot.succes} | ${await t('borrow_success_normal', {
          amount: formatCurrency(borrowAmount),
          emoji: chooseEmoji(borrowAmount),
          credit: creditScore
        })}`
      );
    }
  }

  // ── pay ───────────────────────────────────────────────────────────────────
  if (sub === 'pay') {
    if (!args[1] || isNaN(args[1]) || parseInt(args[1]) <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('pay_invalid_amount')}`, 8000);
      return;
    }

    let paymentAmount = parseInt(args[1]);
    const isVip = !!(await client.db.get(`vips.${userId}`));
    let userBalance = (await client.db.get(`money_${userId}`)) || 0;
    let loanData = (await client.db.get(`loan_${userId}`)) || { amount: 0, time: null };
    let creditScore = (await client.db.get(`credit_${userId}`)) || 100;

    if (loanData.amount <= 0) {
      const msg = isVip ? await t('pay_no_loan_vip') : await t('pay_no_loan_normal');
      await errorReply(message, msg, 8000);
      return;
    }

    const lastLoanTime = moment(loanData.time);
    const currentTime = moment().tz('Europe/Istanbul');
    const daysPassed = currentTime.diff(lastLoanTime, 'days');
    const interestRate = isVip ? 0.02 : 0.05;
    const totalInterest = Math.floor(
      loanData.amount * Math.pow(1 + interestRate, daysPassed) - loanData.amount
    );

    if (daysPassed > 0) {
      loanData.amount += totalInterest;
      creditScore -= daysPassed * (isVip ? 1 : 2);
    }

    paymentAmount = Math.min(paymentAmount, loanData.amount, userBalance);
    if (paymentAmount <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('pay_insufficient_funds')}`, 8000);
      return;
    }

    userBalance -= paymentAmount;
    await client.db.set(`money_${userId}`, userBalance);
    const remainingLoan = loanData.amount - paymentAmount;

    if (remainingLoan <= 0) {
      await client.db.set(`loan_${userId}`, { amount: 0, time: null });
      const loanDuration = currentTime.diff(lastLoanTime, 'hours');
      if (loanDuration < 24 && loanData.amount >= 100000) creditScore += 15;
      else if (loanDuration < 48) creditScore += 10;
      if (paymentAmount >= loanData.amount / 2) creditScore += 5;
      if (daysPassed === 0) creditScore += 10;
      await client.db.set(`credit_${userId}`, creditScore);

      return message.reply(
        `${emojis.bot.succes} | ${await t('pay_complete', { credit: creditScore })}`
      );
    } else {
      await client.db.set(`loan_${userId}`, { amount: remainingLoan, time: loanData.time });
      await client.db.set(`credit_${userId}`, creditScore);
      return message.reply(
        `${emojis.bot.succes} | ${await t('pay_partial', {
          paid: formatCurrency(paymentAmount),
          remaining: formatCurrency(remainingLoan),
          emoji: chooseEmoji(remainingLoan),
          credit: creditScore
        })}`
      );
    }
  }

  // ── status ────────────────────────────────────────────────────────────────
  if (sub === 'status') {
    const loanData = (await client.db.get(`loan_${userId}`)) || { amount: 0, time: null };
    const creditScore = (await client.db.get(`credit_${userId}`)) || 100;

    if (loanData.amount <= 0) {
      return message.reply(
        `${emojis.bot.succes} | ${await t('status_no_loan', { credit: creditScore })}`
      );
    }

    const since = loanData.time
      ? `<t:${Math.floor(new Date(loanData.time).getTime() / 1000)}:R>`
      : '—';
    return message.reply(
      await t('status_info', {
        amount: formatCurrency(loanData.amount),
        emoji: chooseEmoji(loanData.amount),
        time: since,
        credit: creditScore
      })
    );
  }

  await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_subcommand')}`, 8000);
};
