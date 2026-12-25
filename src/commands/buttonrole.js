const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { QuickDB } = require('quick.db');
const db = new QuickDB();
const emojis = require('../emoji.json');

module.exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'buttonrole', key, placeholders);
  const prefix =
    (await db.get(`prefix_${message.guild.id}`)) ||
    client.config?.prefix ||
    '!';

  const usagePlaceholders = async () => ({
    prefix,
    setup: await t('usage_setup'),
    remove: await t('usage_remove'),
    role: await t('usage_role'),
    emoji: await t('usage_emoji'),
    role2: await t('usage_role2'),
    emoji2: await t('usage_emoji2'),
  });

  if (!args[0]) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('error_usage', await usagePlaceholders())}`,
      8000,
    );
    return;
  }

  const action = args[0].toLowerCase();
  const guildId = message.guild.id;

  if (action === 'setup' || action === 'kur') {
    const input = args.slice(1).join(' ').split(';');
    if (input.length < 2) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_min_pairs')}`, 8000);
      return;
    }

    const pairs = [];
    for (let i = 0; i < input.length; i += 2) {
      const roleMention = input[i]?.trim();
      const emoji = input[i + 1]?.trim();
      if (!roleMention || !emoji) continue;

      const role = message.mentions.roles.find(
        (r) => r.toString() === roleMention
      );
      if (!role) {
        await errorReply(message, `${emojis.bot.error} | ${await t('error_role_not_found', { role: roleMention })}`, 8000);
        return;
      }

      pairs.push({ roleId: role.id, emoji });
    }

    if (pairs.length === 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_pairs')}`, 8000);
      return;
    }

    const pairsText = pairs.map((p) => `${p.emoji} → <@&${p.roleId}>`).join('\n');
    const embed = new MessageEmbed()
      .setTitle(await t('menu_title'))
      .setDescription(await t('menu_description', { pairs: pairsText }))
      .setColor('#5865F2');

    const rows = [];
    for (let i = 0; i < pairs.length; i += 5) {
      const row = new MessageActionRow();
      pairs.slice(i, i + 5).forEach((p) => {
        row.addComponents(
          new MessageButton()
            .setCustomId(`butonrol_${p.roleId}`)
            .setLabel(' ')
            .setEmoji(p.emoji)
            .setStyle('SECONDARY')
        );
      });
      rows.push(row);
    }

    const sent = await message.channel.send({
      embeds: [embed],
      components: rows,
    });
    await db.set(`butonrol_${guildId}`, {
      channelId: sent.channel.id,
      messageId: sent.id,
      pairs,
    });

    const successMsg = await message.reply(`${emojis.bot.succes} | ${await t('success_setup')}`);
    setTimeout(() => {
      message.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  if (action === 'remove' || action === 'sil') {
    const data = await db.get(`butonrol_${guildId}`);
    if (!data) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_not_setup')}`, 8000);
      return;
    }

    try {
      const ch = await message.guild.channels.fetch(data.channelId);
      const msg = await ch.messages.fetch(data.messageId);
      await msg.delete().catch(() => {});
    } catch {}

    await db.delete(`butonrol_${guildId}`);
    const successMsg = await message.reply(`${emojis.bot.succes} | ${await t('success_removed')}`);
    setTimeout(() => {
      message.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
};

module.exports.help = {
  name: 'buttonrole',
  usage: 'buttonrole setup @role ; 😀 ; @role2 ; 🔥 | buttonrole remove',
  description: 'Sets up role selection system with emoji buttons',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_ROLES'],
};
