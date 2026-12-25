const {
  MessageEmbed,
  MessageActionRow,
  MessageSelectMenu,
} = require('discord.js');

const emojis = require('../../emoji.json');
const { getLang } = require('../helpers/languageHelper');

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money?.high || '💰';
  if (amount > 10000) return emojis.money?.medium || '💵';
  return emojis.money?.low || '🪙';
}

const SUCC = (emojis.bot && emojis.bot.succes) || '✅';
const ERR = (emojis.bot && emojis.bot.error) || '❌';

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const isVip = !!(await client.db.get(`vips.${userId}`));
  const displayName = message.member?.displayName || message.author.username;
  const t = async (key, ph = {}) => await getLang(userId, 'games', `keno_${key}`, ph);
  const tS = async (key, ph = {}) => await getLang(userId, 'games', key, ph);

  let balance = await client.eco
    .fetchMoney(userId)
    .then((b) =>
      typeof b === 'object' && b != null && b.amount != null
        ? Number(b.amount)
        : Number(b) || 0,
    );
  const balanceEmoji = chooseEmoji(balance);

  if (balance < 10) {
    return message.channel.send(
      `${ERR} ${await t('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`,
    );
  }

  const embed = new MessageEmbed()
    .setTitle(isVip ? `👑 [VIP] 🎲 ${await t('bet_title')}` : `${SUCC} 🎲 ${await t('bet_title')}`)
    .setDescription(
      await t('bet_desc', {
        balance: balance.toLocaleString(),
        emoji: balanceEmoji,
        minmax: await tS('bet_minmax'),
      }),
    )
    .setColor(isVip ? '#e1b12c' : 'GOLD');

  const row = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('bet_amount')
      .setPlaceholder(await tS('bet_placeholder'))
      .addOptions([
        { label: '10', value: '10' },
        { label: '50', value: '50' },
        { label: '100', value: '100' },
        { label: '1.000', value: '1000' },
        { label: '10.000', value: '10000' },
        { label: '50.000', value: '50000' },
        { label: '75.000', value: '75000' },
        { label: '100.000', value: '100000' },
        { label: '250.000', value: '250000' },
        { label: await tS('bet_all'), value: 'all' },
      ]),
  );

  const menuMsg = await message.channel.send({
    embeds: [embed],
    components: [row],
  });

  const filter = (i) => i.user.id === userId && i.customId === 'bet_amount';

  let selectionInteraction;
  let betAmount;

  while (true) {
    try {
      selectionInteraction = await menuMsg.awaitMessageComponent({
        filter,
        componentType: 'SELECT_MENU',
        time: 60000,
      });
      await selectionInteraction.deferUpdate();

      const choice = selectionInteraction.values[0];
      balance = await client.eco
        .fetchMoney(userId)
        .then((b) =>
          typeof b === 'object' && b != null && b.amount != null
            ? Number(b.amount)
            : Number(b) || 0,
        );
      betAmount =
        choice === 'all' ? Math.min(balance, 250000) : parseInt(choice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await selectionInteraction.followUp({
          content: `${ERR} ${await t('bet_invalid', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      if (betAmount > balance) {
        await selectionInteraction.followUp({
          content: `${ERR} ${await t('bet_insufficient', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      break;
    } catch (err) {
      await menuMsg.edit({
        content: `${ERR} ${await t('bet_timeout')}`,
        embeds: [],
        components: [],
      });
      return;
    }
  }

  await client.eco.removeMoney(userId, betAmount);
  const betEmoji = chooseEmoji(betAmount);

  const kenoEmbed = new MessageEmbed()
    .setTitle(
      isVip ? `👑 [VIP] 🎲 ${await t('pick_title')}` : `${SUCC} 🎲 ${await t('pick_title')}`,
    )
    .setDescription(
      await t('pick_desc', {
        bet: betAmount.toLocaleString(),
        emoji: betEmoji,
        payouts: await t('payouts'),
      }),
    )
    .setColor(isVip ? '#e1b12c' : 'GOLD');

  await selectionInteraction.followUp({ embeds: [kenoEmbed] });

  const numberCollector = message.channel.createMessageCollector({
    filter: (m) => m.author.id === userId,
    time: 30000,
    max: 1,
  });

  numberCollector.on('collect', async (numberMsg) => {
    const selected = numberMsg.content
      .split(/\s+/)
      .map((n) => parseInt(n, 10))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 80);

    if (selected.length === 0 || selected.length > 10) {
      return numberMsg.reply(
        `${ERR} ${await t('invalid_pick', { user: displayName })}`,
      );
    }
    numberCollector.stop();

    const drawn = [];
    if (isVip && selected.length > 0) {
      const numToInject = Math.min(
        selected.length,
        Math.floor(Math.random() * 3) + 1,
      );
      const shuffledSelected = [...selected].sort(() => 0.5 - Math.random());
      for (let i = 0; i < numToInject; i++) {
        drawn.push(shuffledSelected[i]);
      }
    }

    while (drawn.length < 20) {
      const n = Math.floor(Math.random() * 80) + 1;
      if (!drawn.includes(n)) drawn.push(n);
    }

    const matched = selected.filter((n) => drawn.includes(n));
    let winnings = 0;
    if (matched.length === 0) winnings = 0;
    else if (matched.length <= 3) winnings = betAmount * 2;
    else if (matched.length <= 6) winnings = betAmount * 5;
    else if (matched.length <= 9) winnings = betAmount * 10;
    else if (matched.length === 10) winnings = betAmount * 100;

    if (winnings > 0) {
      await client.eco.addMoney(userId, winnings);
    }

    const winEmoji = chooseEmoji(winnings);

    const resultEmbed = new MessageEmbed()
      .setTitle(
        winnings > 0
          ? isVip
            ? `👑 [VIP] 🎲 ${await t('result_title_won_vip')}`
            : `${SUCC} 🎲 ${await t('result_title_won')}`
          : isVip
            ? `👑 [VIP] 🎲 ${await t('result_title')}`
            : `${ERR} 🎲 ${await t('result_title')}`,
      )
      .setDescription(
        await t('result_desc', {
          drawn: drawn.join(', '),
          selected: selected.join(', '),
          matched: matched.join(', ') || '–',
          winnings: winnings.toLocaleString(),
          emoji: winEmoji,
        }),
      )
      .setColor(winnings > 0 ? (isVip ? '#FFD700' : 'GREEN') : 'RED');

    await numberMsg.reply({ embeds: [resultEmbed] });
  });

  numberCollector.on('end', async (collected, reason) => {
    if (reason === 'time' && collected.size === 0) {
      message.channel.send(
        `${ERR} ${await t('pick_timeout', { user: displayName })}`,
      );
    }
  });
};
