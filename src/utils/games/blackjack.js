const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  MessageSelectMenu,
} = require('discord.js');
const emojis = require('../../emoji.json');
const { getLang } = require('../helpers/languageHelper');

const cardEmoji = emojis.cards || {};

function chooseEmoji(amount) {
  const money = emojis.money || {};
  if (amount > 100000) return money.high || '💰';
  if (amount > 10000) return money.medium || '💵';
  return money.low || '🪙';
}

function formatHand(hand) {
  return hand
    .map((card) => cardEmoji[`${card.value}${card.suit}`] || cardEmoji[card.value] || `${card.value}${card.suit}`)
    .join(' ');
}

function createDeck() {
  const suits = ['♠', '♥', '♦', '♣'];
  const values = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const deck = [];
  for (const suit of suits) {
    for (const value of values) {
      deck.push({ suit, value });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function calculateHandValue(hand) {
  let value = 0;
  let aceCount = 0;
  for (const card of hand) {
    if (['J', 'Q', 'K'].includes(card.value)) value += 10;
    else if (card.value === 'A') { aceCount++; value += 11; }
    else value += parseInt(card.value, 10);
  }
  while (value > 21 && aceCount > 0) { value -= 10; aceCount--; }
  return value;
}

const SUCC = (emojis.bot && emojis.bot.succes) || '✅';
const ERR  = (emojis.bot && emojis.bot.error)  || '❌';

exports.execute = async (client, message) => {
  const user = message.author;
  const displayName = message.member?.displayName || user.username;
  const isVip = !!(await client.db.get(`vips.${user.id}`));
  const t = async (key, ph = {}) => await getLang(user.id, 'games', `blackjack_${key}`, ph);
  const tS = async (key, ph = {}) => await getLang(user.id, 'games', key, ph);

  let balData;
  try {
    balData = await client.eco.fetchMoney(user.id);
  } catch (e) {
    console.error('blackjack fetchMoney hata:', e);
    return message.channel.send(`${ERR} | ${await tS('fetch_error')}`);
  }

  let balance =
    typeof balData === 'object' && balData.amount != null
      ? balData.amount
      : Number(balData) || 0;

  if (balance < 10) {
    return message.channel.send(
      `${ERR} | ${await tS('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`
    );
  }

  // ── Bahis seçim menüsü ──────────────────────────────────────────────────
  const betEmbed = new MessageEmbed()
    .setTitle(isVip ? `👑 [VIP] 🃏 ${await t('bet_title')}` : `${SUCC} 🃏 ${await t('bet_title')}`)
    .setDescription(
      await t('bet_desc', {
        balance: balance.toLocaleString(),
        emoji: chooseEmoji(balance),
      })
    )
    .setColor(isVip ? '#e1b12c' : 'GREEN');

  const betRow = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('bj_bet')
      .setPlaceholder(await tS('bet_placeholder'))
      .addOptions([
        { label: '10',     value: '10' },
        { label: '50',     value: '50' },
        { label: '100',    value: '100' },
        { label: '1.000',  value: '1000' },
        { label: '10.000', value: '10000' },
        { label: '50.000', value: '50000' },
        { label: '75.000', value: '75000' },
        { label: '100.000', value: '100000' },
        { label: '250.000', value: '250000' },
        { label: await tS('bet_all'), value: 'all' },
      ])
  );

  const menuMsg = await message.channel.send({ embeds: [betEmbed], components: [betRow] });

  const betFilter = (i) => i.user.id === user.id && i.customId === 'bj_bet';
  let selectionInteraction;
  let betAmount;

  while (true) {
    try {
      selectionInteraction = await menuMsg.awaitMessageComponent({
        filter: betFilter,
        componentType: 'SELECT_MENU',
        time: 120000,
      });

      const choice = selectionInteraction.values[0];
      const refreshed = await client.eco.fetchMoney(user.id);
      const freshBalance =
        typeof refreshed === 'object' && refreshed.amount != null
          ? refreshed.amount
          : Number(refreshed) || 0;

      betAmount = choice === 'all' ? Math.min(freshBalance, 250000) : parseInt(choice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await selectionInteraction.reply({
          content: `${ERR} | ${await t('bet_invalid', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }
      if (betAmount > freshBalance) {
        await selectionInteraction.reply({
          content: `${ERR} | ${await t('bet_insufficient', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }
      break;
    } catch {
      try { await menuMsg.edit({ content: `${ERR} | ${await tS('timeout')}`, embeds: [], components: [] }); } catch {}
      return;
    }
  }

  // Bahsi düş
  await client.eco.removeMoney(user.id, betAmount);

  // ── Deste ve eller ──────────────────────────────────────────────────────
  const deck = createDeck();
  let userHand   = [deck.pop(), deck.pop()];
  let dealerHand = [deck.pop(), deck.pop()];

  // ── İlk blackjack kontrolü ─────────────────────────────────────────────
  if (calculateHandValue(userHand) === 21) {
    const winnings = Math.floor(betAmount * 2.5); // blackjack 3:2
    await client.eco.addMoney(user.id, winnings);
    const bjEmbed = new MessageEmbed()
      .setTitle('🃏 BLACKJACK!')
      .setColor('GOLD')
      .setDescription(
        await t('bj_desc', {
          user: displayName,
          hand: formatHand(userHand),
          dealer: formatHand(dealerHand),
          winnings: winnings.toLocaleString(),
          emoji: chooseEmoji(winnings),
        })
      )
      .setTimestamp();
    try { await selectionInteraction.update({ embeds: [bjEmbed], components: [] }); } catch {}
    return;
  }

  // ── Oyun embed + butonları ─────────────────────────────────────────────
  const buildGameEmbed = async (extraDesc = '') => {
    const userVal   = calculateHandValue(userHand);
    const dealerOpen = formatHand([dealerHand[0]]);
    return new MessageEmbed()
      .setTitle(isVip ? `👑 [VIP] 🃏 ${await t('game_title')}` : `🃏 ${await t('game_title')}`)
      .setColor(isVip ? '#e1b12c' : 'GREEN')
      .setDescription(
        await t('game_desc', {
          bet: betAmount.toLocaleString(),
          emoji: chooseEmoji(betAmount),
          hand: formatHand(userHand),
          total: userVal,
          dealer: dealerOpen,
          back: emojis.cardBack || '🂠',
          extra: extraDesc,
        })
      )
      .setTimestamp();
  };

  const actionRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('bj_hit').setLabel(await t('btn_hit')).setStyle('PRIMARY'),
    new MessageButton().setCustomId('bj_stay').setLabel(await t('btn_stay')).setStyle('SECONDARY'),
    new MessageButton().setCustomId('bj_double').setLabel(await t('btn_double')).setStyle('SUCCESS')
  );

  try {
    await selectionInteraction.update({ embeds: [await buildGameEmbed()], components: [actionRow] });
  } catch {
    await menuMsg.edit({ embeds: [await buildGameEmbed()], components: [actionRow] });
  }

  const gameFilter = (i) => i.user.id === user.id;
  const collector = menuMsg.createMessageComponentCollector({ filter: gameFilter, time: 120000 });

  const finishGame = async (interaction) => {
    // Dağıtıcı 17'ye gelene kadar çeker
    let dealerVal = calculateHandValue(dealerHand);
    while (dealerVal < 17) {
      dealerHand.push(deck.pop());
      dealerVal = calculateHandValue(dealerHand);
    }

    const userVal = calculateHandValue(userHand);

    let resultTitle, resultColor, moneyResult;

    if (dealerVal > 21 || userVal > dealerVal) {
      // Kazandı
      const winnings = betAmount * 2;
      await client.eco.addMoney(user.id, winnings);
      resultTitle = await t('res_win_title');
      resultColor = 'GOLD';
      moneyResult = `+**${winnings.toLocaleString()}** ${chooseEmoji(winnings)}`;
    } else if (userVal === dealerVal) {
      // Berabere
      await client.eco.addMoney(user.id, betAmount);
      resultTitle = await t('res_draw_title');
      resultColor = 'YELLOW';
      moneyResult = await t('res_draw_money', { bet: betAmount.toLocaleString(), emoji: chooseEmoji(betAmount) });
    } else {
      // Kaybetti
      resultTitle = await t('res_lose_title');
      resultColor = 'RED';
      moneyResult = `-**${betAmount.toLocaleString()}** ${chooseEmoji(betAmount)}`;
    }

    const resultDesc = await t('res_desc', {
      bet: betAmount.toLocaleString(),
      emoji: chooseEmoji(betAmount),
      hand: formatHand(userHand),
      userVal,
      dealer: formatHand(dealerHand),
      dealerVal,
      money: moneyResult,
    });

    const resultEmbed = new MessageEmbed()
      .setTitle(resultTitle)
      .setColor(resultColor)
      .setDescription(resultDesc)
      .setTimestamp();

    try { await interaction.update({ embeds: [resultEmbed], components: [] }); } catch {
      try { await menuMsg.edit({ embeds: [resultEmbed], components: [] }); } catch {}
    }
    collector.stop('done');
  };

  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'bj_hit') {
      const newCard = deck.pop();
      userHand.push(newCard);
      const userVal = calculateHandValue(userHand);

      if (userVal > 21) {
        // Büst
        const bustEmbed = new MessageEmbed()
          .setTitle(await t('bust_title'))
          .setColor('RED')
          .setDescription(
            await t('bust_desc', {
              card: formatHand([newCard]),
              hand: formatHand(userHand),
              total: userVal,
              bet: betAmount.toLocaleString(),
              emoji: chooseEmoji(betAmount),
            })
          )
          .setTimestamp();
        try { await interaction.update({ embeds: [bustEmbed], components: [] }); } catch {
          try { await menuMsg.edit({ embeds: [bustEmbed], components: [] }); } catch {}
        }
        collector.stop('bust');
        return;
      }

      // 21 ise otomatik dur
      if (userVal === 21) {
        return finishGame(interaction);
      }

      try { await interaction.update({ embeds: [await buildGameEmbed(await t('drawn_card', { card: formatHand([newCard]) }))], components: [actionRow] }); } catch {}

    } else if (interaction.customId === 'bj_stay') {
      await finishGame(interaction);

    } else if (interaction.customId === 'bj_double') {
      // Double down: bahsi iki katına çıkar, bir kart çek, otomatik dur
      const freshBal = await client.eco.fetchMoney(user.id);
      const freshAmount =
        typeof freshBal === 'object' && freshBal.amount != null
          ? freshBal.amount
          : Number(freshBal) || 0;

      if (freshAmount < betAmount) {
        await interaction.reply({ content: `${ERR} | ${await t('double_no_balance')}`, ephemeral: true });
        return;
      }
      await client.eco.removeMoney(user.id, betAmount);
      betAmount *= 2;

      const newCard = deck.pop();
      userHand.push(newCard);
      const userVal = calculateHandValue(userHand);

      if (userVal > 21) {
        const bustEmbed = new MessageEmbed()
          .setTitle(await t('bust_double_title'))
          .setColor('RED')
          .setDescription(
            await t('bust_double_desc', {
              card: formatHand([newCard]),
              hand: formatHand(userHand),
              total: userVal,
              bet: betAmount.toLocaleString(),
              emoji: chooseEmoji(betAmount),
            })
          )
          .setTimestamp();
        try { await interaction.update({ embeds: [bustEmbed], components: [] }); } catch {
          try { await menuMsg.edit({ embeds: [bustEmbed], components: [] }); } catch {}
        }
        collector.stop('bust');
        return;
      }
      await finishGame(interaction);
    }
  });

  collector.on('end', (_, reason) => {
    if (!['done', 'bust'].includes(reason)) {
      menuMsg.edit({ components: [] }).catch(() => {});
    }
  });
};
