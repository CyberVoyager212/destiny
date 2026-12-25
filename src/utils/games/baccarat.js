const {
  MessageEmbed,
  MessageActionRow,
  MessageSelectMenu,
  MessageButton,
} = require('discord.js');

const emojis = require('../../emoji.json');
const { getLang } = require('../helpers/languageHelper');

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const isVip = !!(await client.db.get(`vips.${userId}`));
  const displayName = message.member?.displayName || message.author.username;
  const t = async (key, ph = {}) => await getLang(userId, 'games', `baccarat_${key}`, ph);
  const tS = async (key, ph = {}) => await getLang(userId, 'games', key, ph);

  const balance = await client.eco.fetchMoney(userId);
  const balanceEmoji = chooseEmoji(balance);

  if (balance < 10) {
    return message.reply(
      `${emojis.bot.error} | ${await tS('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`,
    );
  }

  const betEmbed = new MessageEmbed()
    .setTitle(
      isVip
        ? `👑 [VIP] ${await t('bet_title')}`
        : `${emojis.bot.succes} | ${await t('bet_title')}`,
    )
    .setDescription(
      await t('bet_desc', {
        balance: balance.toLocaleString(),
        emoji: balanceEmoji,
        minmax: await tS('bet_minmax'),
      }),
    )
    .setColor(isVip ? '#e1b12c' : 'GOLD');

  const betRow = new MessageActionRow().addComponents(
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

  const betMsg = await message.channel.send({
    embeds: [betEmbed],
    components: [betRow],
  });

  async function promptBet() {
    const overallTimeout = Date.now() + 3 * 60 * 1000;
    let attemptTimeout = 30000;

    while (Date.now() < overallTimeout) {
      try {
        const collected = await betMsg.awaitMessageComponent({
          filter: (i) => i.user.id === userId && i.customId === 'bet_amount',
          componentType: 'SELECT_MENU',
          time: attemptTimeout,
        });

        await collected.deferUpdate();

        const choice = collected.values[0];
        const betAmount =
          choice === 'all' ? Math.min(balance, 250000) : parseInt(choice, 10);

        if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
          await collected.followUp({
            content: `${emojis.bot.error} | ${await t('bet_invalid', { user: displayName })}`,
            ephemeral: true,
          });
          attemptTimeout = 60000;
          continue;
        }

        if (betAmount > balance) {
          await collected.followUp({
            content: `${emojis.bot.error} | ${await t('bet_insufficient', { user: displayName })}`,
            ephemeral: true,
          });
          attemptTimeout = 60000;
          continue;
        }

        return betAmount;
      } catch (err) {
        return null;
      }
    }
    return null;
  }

  const betAmount = await promptBet();

  if (!betAmount) {
    return betMsg.edit({
      content: `${emojis.bot.error} | ${await t('bet_timeout', { user: displayName })}`,
      embeds: [],
      components: [],
    });
  }

  await client.eco.removeMoney(userId, betAmount);
  const betEmoji = chooseEmoji(betAmount);

  const buttonRow = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('player')
      .setLabel(await t('btn_player'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('banker')
      .setLabel(await t('btn_banker'))
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('tie')
      .setLabel(await t('btn_tie'))
      .setStyle('SUCCESS'),
  );

  const choiceEmbed = new MessageEmbed()
    .setTitle(
      isVip
        ? `👑 [VIP] ${await t('choice_title')}`
        : `${emojis.bot.succes} | ${await t('choice_title')}`,
    )
    .setDescription(
      await t('choice_desc', {
        bet: betAmount.toLocaleString(),
        emoji: betEmoji,
      }),
    )
    .setColor(isVip ? '#e1b12c' : 'GOLD');

  const choiceMsg = await message.channel.send({
    embeds: [choiceEmbed],
    components: [buttonRow],
  });

  try {
    const btnInt = await choiceMsg.awaitMessageComponent({
      filter: (btn) => btn.user.id === userId && btn.customId,
      componentType: 'BUTTON',
      time: 30000,
    });

    await btnInt.deferUpdate();
    const betChoice = btnInt.customId;

    const deck = [
      'A',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      'J',
      'Q',
      'K',
    ];
    const getCardValue = (c) => {
      if (c === 'A') return 1;
      if (['10', 'J', 'Q', 'K'].includes(c)) return 0;
      return parseInt(c);
    };
    const draw = () => deck[Math.floor(Math.random() * deck.length)];

    let playerCards = [draw(), draw()];
    let bankerCards = [draw(), draw()];
    let playerScore =
      (getCardValue(playerCards[0]) + getCardValue(playerCards[1])) % 10;
    let bankerScore =
      (getCardValue(bankerCards[0]) + getCardValue(bankerCards[1])) % 10;

    const wouldWin =
      (playerScore > bankerScore && betChoice === 'player') ||
      (bankerScore > playerScore && betChoice === 'banker') ||
      (playerScore === bankerScore && betChoice === 'tie');

    if (!wouldWin && isVip && Math.random() < 0.25) {
      for (let attempt = 0; attempt < 10; attempt++) {
        playerCards = [draw(), draw()];
        bankerCards = [draw(), draw()];
        playerScore =
          (getCardValue(playerCards[0]) + getCardValue(playerCards[1])) % 10;
        bankerScore =
          (getCardValue(bankerCards[0]) + getCardValue(bankerCards[1])) % 10;
        if (
          (playerScore > bankerScore && betChoice === 'player') ||
          (bankerScore > playerScore && betChoice === 'banker') ||
          (playerScore === bankerScore && betChoice === 'tie')
        ) {
          break;
        }
      }
    }

    let resultText = '';
    let winnings = 0;
    if (playerScore > bankerScore) {
      resultText = await t('result_player');
      if (betChoice === 'player') winnings = Math.floor(betAmount * 2);
    } else if (bankerScore > playerScore) {
      resultText = await t('result_banker');
      if (betChoice === 'banker') winnings = Math.floor(betAmount * 1.95);
    } else {
      resultText = await t('result_tie');
      if (betChoice === 'tie') winnings = Math.floor(betAmount * 8);
    }

    if (winnings > 0) {
      await client.eco.addMoney(userId, winnings);
    }

    const winEmoji = chooseEmoji(winnings);
    const resultEmbed = new MessageEmbed()
      .setTitle(
        winnings > 0
          ? isVip
            ? `👑 [VIP] ${await t('result_title_won_vip')}`
            : `${emojis.bot.succes} | ${await t('result_title_won')}`
          : isVip
            ? `👑 [VIP] ${await t('result_title')}`
            : `${emojis.bot.error} | 🎲 ${await t('result_title')}`,
      )
      .setDescription(
        await t('result_desc', {
          result: resultText,
          playerCards: playerCards.join(' - '),
          playerScore,
          bankerCards: bankerCards.join(' - '),
          bankerScore,
          winnings: winnings.toLocaleString(),
          emoji: winEmoji,
        }),
      )
      .setColor(winnings > 0 ? (isVip ? '#FFD700' : 'GREEN') : 'RED');

    await btnInt.editReply({ embeds: [resultEmbed], components: [] });
  } catch (err) {
    return choiceMsg.edit({
      content: `${emojis.bot.error} | ${await t('choice_timeout', { user: displayName })}`,
      embeds: [],
      components: [],
    });
  }
};
