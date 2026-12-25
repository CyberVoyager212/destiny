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

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const isVip = !!(await client.db.get(`vips.${userId}`));
  const displayName = message.member?.displayName || message.author.username;
  const t = async (key, ph = {}) => await getLang(userId, 'games', `sicbo_${key}`, ph);
  const tShared = async (key, ph = {}) => await getLang(userId, 'games', key, ph);

  let balance = await client.eco.fetchMoney(userId);
  const balanceEmoji = chooseEmoji(balance);

  if (balance < 10) {
    return message.reply(
      `${emojis.bot.error} | ${await tShared('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`,
    );
  }

  const betEmbed = new MessageEmbed()
    .setTitle(
      isVip ? `👑 [VIP] ${await t('bet_title')}` : `${emojis.bot.succes} ${await t('bet_title')}`,
    )
    .setDescription(
      await t('bet_desc', {
        balance: balance.toLocaleString(),
        emoji: balanceEmoji,
        minmax: await tShared('bet_minmax'),
      }),
    )
    .setColor(isVip ? '#e1b12c' : 'BLUE');

  const betRow = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('bet_amount')
      .setPlaceholder(await tShared('bet_placeholder'))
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
        { label: await tShared('bet_all'), value: 'all' },
      ]),
  );

  const betMsg = await message.channel.send({
    embeds: [betEmbed],
    components: [betRow],
  });

  const filter = (i) => i.user.id === userId && i.customId === 'bet_amount';

  let selectionInteraction;
  let betAmount;

  while (true) {
    try {
      selectionInteraction = await betMsg.awaitMessageComponent({
        filter,
        componentType: 'SELECT_MENU',
        time: 60000,
      });
      await selectionInteraction.deferUpdate();

      const choice = selectionInteraction.values[0];
      balance = await client.eco.fetchMoney(userId);
      betAmount =
        choice === 'all' ? Math.min(balance, 250000) : parseInt(choice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await selectionInteraction.followUp({
          content: `${emojis.bot.error} | ${await t('bet_invalid', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      if (betAmount > balance) {
        await selectionInteraction.followUp({
          content: `${emojis.bot.error} | ${await t('bet_insufficient', { user: displayName })}`,
          ephemeral: true,
        });
        continue;
      }

      break;
    } catch (err) {
      await betMsg.edit({
        content: `${emojis.bot.error} | ${await t('bet_timeout', { user: displayName })}`,
        embeds: [],
        components: [],
      });
      return;
    }
  }

  await client.eco.removeMoney(userId, betAmount);
  const betEmoji = chooseEmoji(betAmount);

  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('high')
      .setLabel(await t('btn_high'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('low')
      .setLabel(await t('btn_low'))
      .setStyle('DANGER'),
  );

  const chooseEmbed = new MessageEmbed()
    .setTitle(
      isVip ? `👑 [VIP] ${await t('choose_title')}` : `${emojis.bot.succes} ${await t('choose_title')}`,
    )
    .setDescription(
      await t('choose_desc', {
        bet: betAmount.toLocaleString(),
        emoji: betEmoji,
      }),
    )
    .setColor(isVip ? '#e1b12c' : 'BLUE');

  const chooseMsg = await selectionInteraction.followUp({
    embeds: [chooseEmbed],
    components: [row],
    fetchReply: true,
  });

  const btnFilter = (i) => i.user.id === userId;
  try {
    const btn = await chooseMsg.awaitMessageComponent({
      filter: btnFilter,
      componentType: 'BUTTON',
      time: 30000,
    });
    await btn.deferUpdate();
    const btnChoice = btn.customId;

    const roll = () => Math.floor(Math.random() * 6) + 1;
    let dices = [roll(), roll(), roll()];
    let total = dices.reduce((a, b) => a + b, 0);

    let isHigh = total >= 11 && total <= 17;
    let isLow = total >= 4 && total <= 10;
    let won =
      (btnChoice === 'high' && isHigh) || (btnChoice === 'low' && isLow);

    if (!won && isVip && Math.random() < 0.25) {
      for (let attempt = 0; attempt < 15; attempt++) {
        dices = [roll(), roll(), roll()];
        total = dices.reduce((a, b) => a + b, 0);
        isHigh = total >= 11 && total <= 17;
        isLow = total >= 4 && total <= 10;
        won =
          (btnChoice === 'high' && isHigh) || (btnChoice === 'low' && isLow);
        if (won) break;
      }
    }

    if (won) {
      await client.eco.addMoney(userId, betAmount);
    }

    const resultEmbed = new MessageEmbed()
      .setTitle(
        won
          ? isVip
            ? `👑 [VIP] ${await t('result_title_won_vip')}`
            : `${emojis.bot.succes} ${await t('result_title_won')}`
          : isVip
            ? `👑 [VIP] ${await t('result_title')}`
            : `${emojis.bot.error} 🎲 ${await t('result_title')}`,
      )
      .setDescription(
        await t('result_desc', {
          dices: dices.join(' - '),
          total,
          outcome: won
            ? await t('result_won', { user: displayName, amount: betAmount.toLocaleString(), emoji: chooseEmoji(betAmount) })
            : await t('result_lost', { amount: betAmount.toLocaleString(), emoji: chooseEmoji(betAmount) }),
        }),
      )
      .setColor(won ? (isVip ? '#FFD700' : 'GREEN') : 'RED');

    await btn.editReply({ embeds: [resultEmbed], components: [] });
  } catch (err) {
    await chooseMsg.edit({
      content: `${emojis.bot.error} | ${await t('choose_timeout', { user: displayName })}`,
      embeds: [],
      components: [],
    });
  }
};
