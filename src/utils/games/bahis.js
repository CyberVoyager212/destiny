const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  MessageSelectMenu,
} = require('discord.js');
const emojis = require('../../emoji.json');
const { getLang } = require('../helpers/languageHelper');

function chooseEmoji(amount) {
  const money = emojis.money || {};
  if (amount > 100000) return money.high || '💰';
  if (amount > 10000) return money.medium || '💵';
  return money.low || '🪙';
}

const SUCC = (emojis.bot && emojis.bot.succes) || '✅';
const ERR  = (emojis.bot && emojis.bot.error)  || '❌';

exports.execute = async (client, message) => {
  const user        = message.author;
  const displayName = message.member?.displayName || user.username;
  const isVip       = !!(await client.db.get(`vips.${user.id}`));
  const t = async (key, ph = {}) => await getLang(user.id, 'games', key, ph);

  let balData;
  try {
    balData = await client.eco.fetchMoney(user.id);
  } catch (e) {
    console.error('bahis fetchMoney hata:', e);
    return message.channel.send(`${ERR} | ${await t('fetch_error')}`);
  }

  let balance =
    typeof balData === 'object' && balData.amount != null
      ? balData.amount
      : Number(balData) || 0;

  if (balance < 10) {
    return message.channel.send(
      `${ERR} | ${await t('low_balance', { user: displayName, emoji: chooseEmoji(10) })}`
    );
  }

  // ── Adım 1: Bahis miktarı ────────────────────────────────────────────────
  const betEmbed = new MessageEmbed()
    .setTitle(isVip ? await t('bahis_bet_title_vip') : `${SUCC} ${await t('bahis_bet_title')}`)
    .setDescription(
      await t('bet_desc', { balance: balance.toLocaleString(), emoji: chooseEmoji(balance) })
    )
    .setColor(isVip ? '#e1b12c' : 'RED');

  const betRow = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('bahis_bet')
      .setPlaceholder(await t('bet_placeholder'))
      .addOptions([
        { label: '10',      value: '10' },
        { label: '50',      value: '50' },
        { label: '100',     value: '100' },
        { label: '1.000',   value: '1000' },
        { label: '10.000',  value: '10000' },
        { label: '50.000',  value: '50000' },
        { label: '75.000',  value: '75000' },
        { label: '100.000', value: '100000' },
        { label: '250.000', value: '250000' },
        { label: await t('bet_all'), value: 'all' },
      ])
  );

  const menuMsg = await message.channel.send({ embeds: [betEmbed], components: [betRow] });

  const userFilter = (i) => i.user.id === user.id;
  let betInteraction;
  let betAmount;

  while (true) {
    try {
      betInteraction = await menuMsg.awaitMessageComponent({
        filter: (i) => userFilter(i) && i.customId === 'bahis_bet',
        componentType: 'SELECT_MENU',
        time: 120000,
      });

      const choice = betInteraction.values[0];
      const refreshed = await client.eco.fetchMoney(user.id);
      const freshBal =
        typeof refreshed === 'object' && refreshed.amount != null
          ? refreshed.amount
          : Number(refreshed) || 0;

      betAmount = choice === 'all' ? Math.min(freshBal, 250000) : parseInt(choice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await betInteraction.reply({ content: `${ERR} | ${await t('bet_invalid_range')}`, ephemeral: true });
        continue;
      }
      if (betAmount > freshBal) {
        await betInteraction.reply({ content: `${ERR} | ${await t('bet_insufficient')}`, ephemeral: true });
        continue;
      }
      break;
    } catch {
      try { await menuMsg.edit({ content: `${ERR} | ${await t('timeout')}`, embeds: [], components: [] }); } catch {}
      return;
    }
  }

  // ── Adım 2: Renk seçimi ──────────────────────────────────────────────────
  const colorEmbed = new MessageEmbed()
    .setTitle(isVip ? `👑 [VIP] ${await t('bahis_color_title')}` : await t('bahis_color_title'))
    .setDescription(
      await t('bahis_color_desc', {
        bet: betAmount.toLocaleString(),
        emoji: chooseEmoji(betAmount),
      })
    )
    .setColor(isVip ? '#e1b12c' : 'RED');

  const colorRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('bahis_kırmızı').setLabel(await t('color_red_btn')).setStyle('DANGER'),
    new MessageButton().setCustomId('bahis_beyaz').setLabel(await t('color_white_btn')).setStyle('SECONDARY'),
    new MessageButton().setCustomId('bahis_siyah').setLabel(await t('color_black_btn')).setStyle('PRIMARY'),
  );

  try {
    await betInteraction.update({ embeds: [colorEmbed], components: [colorRow] });
  } catch {
    await menuMsg.edit({ embeds: [colorEmbed], components: [colorRow] });
  }

  let colorInteraction;
  let colorChoice;

  try {
    colorInteraction = await menuMsg.awaitMessageComponent({
      filter: (i) => userFilter(i) && i.customId.startsWith('bahis_'),
      componentType: 'BUTTON',
      time: 120000,
    });
    colorChoice = colorInteraction.customId.replace('bahis_', '');
  } catch {
    try { await menuMsg.edit({ content: `${ERR} | ${await t('bahis_timeout_cancel')}`, embeds: [], components: [] }); } catch {}
    return;
  }

  // ── Spin ────────────────────────────────────────────────────────────────
  await client.eco.removeMoney(user.id, betAmount);

  const spinEmbed = new MessageEmbed()
    .setTitle(isVip ? await t('bahis_spin_title_vip') : await t('bahis_spin_title'))
    .setDescription(
      await t('bahis_spin_desc', {
        bet: betAmount.toLocaleString(),
        emoji: chooseEmoji(betAmount),
        color: await t(`color_${colorChoice}`),
      })
    )
    .setColor(isVip ? '#e1b12c' : 'ORANGE');

  try {
    await colorInteraction.update({ embeds: [spinEmbed], components: [] });
  } catch {
    await menuMsg.edit({ embeds: [spinEmbed], components: [] });
  }

  await new Promise((r) => setTimeout(r, 2000));

  // ── Sonuç ────────────────────────────────────────────────────────────────
  // VIP: siyahın çıkma olasılığı biraz artar
  const rand = Math.random();
  let result;
  if (isVip) {
    result = rand < 0.45 ? 'kırmızı' : rand < 0.75 ? 'beyaz' : 'siyah';
  } else {
    result = rand < 0.43 ? 'kırmızı' : rand < 0.86 ? 'beyaz' : 'siyah';
  }

  const resultLabel = await t(`color_${result}`);
  const multiplierMap = { kırmızı: 2, beyaz: 2, siyah: 3 };
  const won = result === colorChoice;
  const multiplier = multiplierMap[result];

  let resultEmbed;
  if (won) {
    const reward = betAmount * multiplier;
    await client.eco.addMoney(user.id, reward);
    resultEmbed = new MessageEmbed()
      .setTitle(isVip ? await t('bahis_win_title_vip', { result: resultLabel }) : await t('bahis_win_title', { result: resultLabel }))
      .setColor('GOLD')
      .setDescription(
        await t('bahis_win_desc', {
          choice: await t(`color_${colorChoice}`),
          result: resultLabel,
          reward: reward.toLocaleString(),
          emoji: chooseEmoji(reward),
          mult: multiplier,
        })
      );
  } else {
    resultEmbed = new MessageEmbed()
      .setTitle(await t('bahis_lose_title', { result: resultLabel }))
      .setColor('RED')
      .setDescription(
        await t('bahis_lose_desc', {
          choice: await t(`color_${colorChoice}`),
          result: resultLabel,
          bet: betAmount.toLocaleString(),
          emoji: chooseEmoji(betAmount),
        })
      );
  }

  await menuMsg.edit({ embeds: [resultEmbed] }).catch(() => {});
};
