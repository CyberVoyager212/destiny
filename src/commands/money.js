const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { formatCurrency } = require('../utils/helpers/formatCurrency');
const emojis = require('../emoji.json');

function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.help = {
  name: 'money',
  usage: 'money <add|remove|set|reset> @user [amount]',
  description: 'Admin: user money management',
  category: 'Economy',
  cooldown: 5,
  admin: true,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'money', key, placeholders);
  const sub = args[0]?.toLowerCase();

  // Bilingual subcommand support
  const isAdd = sub === 'add';
  const isRemove = sub === 'remove';
  const isSet = sub === 'set';
  const isReset = sub === 'reset';

  // ── add ───────────────────────────────────────────────────────────────────
  if (isAdd) {
    const user = message.mentions.users.first();
    if (!user) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_user')}`, 8000);
      return;
    }

    const amount = parseInt(args[2]);
    if (!amount || amount <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_amount')}`, 8000);
      return;
    }

    try {
      await client.eco.addMoney(user.id, amount);
      return message.channel.send(
        `${emojis.bot.succes} | ${await t('success_add', {
          user: user.tag,
          amount: formatCurrency(amount),
          emoji: chooseEmoji(amount)
        })}`
      );
    } catch (e) {
      console.error(e);
      await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
      return;
    }
  }

  // ── remove ────────────────────────────────────────────────────────────────
  if (isRemove) {
    const user = message.mentions.users.first();
    if (!user) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_user')}`, 8000);
      return;
    }

    const amount = parseInt(args[2]);
    if (!amount || amount <= 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_amount')}`, 8000);
      return;
    }

    try {
      await client.eco.removeMoney(user.id, amount);
      return message.channel.send(
        `${emojis.bot.succes} | ${await t('success_remove', {
          user: user.tag,
          amount: formatCurrency(amount),
          emoji: chooseEmoji(amount)
        })}`
      );
    } catch (e) {
      console.error(e);
      await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
      return;
    }
  }

  // ── set ───────────────────────────────────────────────────────────────────
  if (isSet) {
    const user = message.mentions.users.first();
    if (!user) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_user')}`, 8000);
      return;
    }

    const amount = parseInt(args[2]);
    if (amount === undefined || isNaN(amount) || amount < 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_amount')}`, 8000);
      return;
    }

    try {
      await client.db.set(`money_${user.id}`, amount);
      return message.channel.send(
        `${emojis.bot.succes} | ${await t('success_set', {
          user: user.tag,
          amount: formatCurrency(amount),
          emoji: chooseEmoji(amount)
        })}`
      );
    } catch (e) {
      console.error(e);
      await errorReply(message, `${emojis.bot.error} | ${await t('error_generic')}`, 8000);
      return;
    }
  }

  // ── reset ─────────────────────────────────────────────────────────────────
  if (isReset) {
    const resetAll = args[1] === 'all';
    const user = message.mentions.users.first();

    if (resetAll) {
      await message.channel.send(`${emojis.bot.succes} | ${await t('resetting_all')}`);
      const members = await message.guild.members.fetch();
      let changed = 0;
      for (const m of members.values()) {
        if (m.user.bot) continue;
        try { await client.db.set(`money_${m.user.id}`, 0); changed++; }
        catch (e) { console.error(e); }
      }
      return message.channel.send({
        embeds: [
          new MessageEmbed()
            .setTitle(`${emojis.bot.succes} | ${await t('reset_all_title')}`)
            .setDescription(await t('reset_all_description', { count: changed }))
            .setColor('#57F287')
            .setTimestamp(),
        ],
      });
    } else if (user) {
      await client.db.set(`money_${user.id}`, 0);
      return message.channel.send({
        embeds: [
          new MessageEmbed()
            .setTitle(`${emojis.bot.succes} | ${await t('reset_user_title')}`)
            .addFields(
              { name: await t('reset_user_field'), value: `<@${user.id}>`, inline: true },
              { name: await t('reset_balance_field'), value: '0', inline: true }
            )
            .setColor('#57F287')
            .setThumbnail(user.displayAvatarURL({ dynamic: true }))
            .setTimestamp(),
        ],
      });
    } else {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_user')}`, 8000);
      return;
    }
  }

  await errorReply(message, `${emojis.bot.error} | ${await t('error_invalid_subcommand')}`, 8000);
};
