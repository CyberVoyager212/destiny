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
    console.error('slot fetchMoney hata:', e);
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

  // ── Bahis seçim menüsü ──────────────────────────────────────────────────
  const betEmbed = new MessageEmbed()
    .setTitle(isVip ? await t('slot_bet_title_vip') : await t('slot_bet_title'))
    .setDescription(
      await t('bet_desc', { balance: balance.toLocaleString(), emoji: chooseEmoji(balance) })
    )
    .setColor(isVip ? '#e1b12c' : 'PURPLE');

  const betRow = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('slot_bet')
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

  const betFilter = (i) => i.user.id === user.id && i.customId === 'slot_bet';
  let selInteraction;
  let betAmount;

  while (true) {
    try {
      selInteraction = await menuMsg.awaitMessageComponent({
        filter: betFilter,
        componentType: 'SELECT_MENU',
        time: 120000,
      });

      const choice = selInteraction.values[0];
      const refreshed = await client.eco.fetchMoney(user.id);
      const freshBal =
        typeof refreshed === 'object' && refreshed.amount != null
          ? refreshed.amount
          : Number(refreshed) || 0;

      betAmount = choice === 'all' ? Math.min(freshBal, 250000) : parseInt(choice, 10);

      if (isNaN(betAmount) || betAmount < 10 || betAmount > 250000) {
        await selInteraction.reply({ content: `${ERR} | ${await t('bet_invalid_range')}`, ephemeral: true });
        continue;
      }
      if (betAmount > freshBal) {
        await selInteraction.reply({ content: `${ERR} | ${await t('bet_insufficient')}`, ephemeral: true });
        continue;
      }
      break;
    } catch {
      try { await menuMsg.edit({ content: `${ERR} | ${await t('timeout')}`, embeds: [], components: [] }); } catch {}
      return;
    }
  }

  await client.eco.removeMoney(user.id, betAmount);

  // ── Spin ────────────────────────────────────────────────────────────────
  const slotEmojis   = [emojis.slot?.slot1 || '🍒', emojis.slot?.slot2 || '🍋', emojis.slot?.slot3 || '⭐'];
  const spin         = emojis.slot?.spinning || '🔄';
  const multipliers  = { 0: 2, 1: 3, 2: 4 };

  const spinDesc = async () => await t('slot_spin_desc', {
    slots: `[ ${revealed.join(' | ')} ]`,
    bet: betAmount.toLocaleString(),
    emoji: chooseEmoji(betAmount),
  });

  const spinEmbed = new MessageEmbed()
    .setTitle(isVip ? await t('slot_spin_title_vip') : await t('slot_spin_title'))
    .setDescription(await t('slot_spin_desc_loading', { bet: betAmount.toLocaleString(), emoji: chooseEmoji(betAmount) }))
    .setColor(isVip ? '#e1b12c' : 'PURPLE');

  try {
    await selInteraction.update({ embeds: [spinEmbed], components: [] });
  } catch {
    await menuMsg.edit({ embeds: [spinEmbed], components: [] });
  }

  await new Promise((r) => setTimeout(r, 1500));

  // VIP için kazanma ihtimali biraz daha yüksek
  const winChance = isVip ? 0.55 : 0.45;
  const win       = Math.random() < winChance;
  const pick      = Math.floor(Math.random() * slotEmojis.length);
  const finalSlots = win
    ? Array(3).fill(slotEmojis[pick])
    : Array.from({ length: 3 }, () => slotEmojis[Math.floor(Math.random() * slotEmojis.length)]);

  // Tek tek aç animasyonu
  const revealed = [spin, spin, spin];
  for (let i = 0; i < 3; i++) {
    revealed[i] = finalSlots[i];
    const midEmbed = new MessageEmbed()
      .setTitle(isVip ? await t('slot_spin_title_vip') : await t('slot_spin_title'))
      .setDescription(await spinDesc())
      .setColor(isVip ? '#e1b12c' : 'PURPLE');
    await menuMsg.edit({ embeds: [midEmbed] }).catch(() => {});
    await new Promise((r) => setTimeout(r, 500));
  }

  // Sonuç
  let resultEmbed;
  if (win) {
    const reward = betAmount * multipliers[pick];
    await client.eco.addMoney(user.id, reward);
    resultEmbed = new MessageEmbed()
      .setTitle(isVip ? await t('slot_win_title_vip') : await t('slot_win_title'))
      .setColor('GOLD')
      .setDescription(
        await t('slot_win_desc', {
          slots: `[ ${finalSlots.join(' | ')} ]`,
          reward: `+${reward.toLocaleString()}`,
          emoji: chooseEmoji(reward),
          mult: multipliers[pick],
        })
      );
  } else {
    resultEmbed = new MessageEmbed()
      .setTitle(await t('slot_lose_title'))
      .setColor('RED')
      .setDescription(
        await t('slot_lose_desc', {
          slots: `[ ${finalSlots.join(' | ')} ]`,
          bet: `-${betAmount.toLocaleString()}`,
          emoji: chooseEmoji(betAmount),
        })
      );
  }

  await menuMsg.edit({ embeds: [resultEmbed] }).catch(() => {});
};
