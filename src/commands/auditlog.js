const { MessageActionRow, MessageButton, MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'auditlog',
  usage: 'auditlog',
  description: 'Lists the last 50 audit log entries',
  category: 'Moderation',
  cooldown: 10,
  permissions: ['VIEW_AUDIT_LOG'],
};

// Track active menus per user: userId -> { menuMsg, userMsg, collector }
const activeMenus = new Map();

const MENU_DURATION = 5 * 60 * 1000; // 5 minutes

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'auditlog', key, placeholders);

  const guild = message.guild;

  if (!guild) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_guild_only', { user: message.member.displayName })}`, 8000);
    return;
  }

  // If user has an existing active menu, clean it up first
  if (activeMenus.has(userId)) {
    const prev = activeMenus.get(userId);
    try { prev.collector.stop('replaced'); } catch {}
    try { await prev.menuMsg.delete(); } catch {}
    try { await prev.userMsg.delete(); } catch {}
    activeMenus.delete(userId);
  }

  try {
    const logs = await guild.fetchAuditLogs({ limit: 50 });
    const entries = await Promise.all(logs.entries.map(async (entry) => {
      const user = entry.executor?.tag || 'Unknown';
      const action = entry.action;
      const target =
        entry.target?.tag ||
        entry.target?.name ||
        entry.target?.id ||
        'Unknown';
      const reason = entry.reason || await t('reason_none');
      return `${await t('log_user', { user })}\n${await t('log_action', { action })}\n${await t('log_target', { target })}\n${await t('log_reason', { reason })}`;
    }));

    if (entries.length === 0) {
      await errorReply(message, `${emojis.bot.error} | ${await t('error_no_logs', { user: message.member.displayName })}`, 8000);
      return;
    }

    let currentPage = 0;
    const perPage = 5;
    const maxPage = Math.ceil(entries.length / perPage) - 1;

    // Calculate expiry timestamp (Unix seconds for Discord <t:> format)
    const expiresAt = Math.floor((Date.now() + MENU_DURATION) / 1000);
    const timestampStr = `<t:${expiresAt}:T>`;

    const createEmbed = async (page) => {
      const start = page * perPage;
      const slice = entries.slice(start, start + perPage);
      let desc =
        slice.map((log, i) => `**${start + i + 1}.**\n${log}`).join('\n\n') +
        `\n\n${await t('embed_expires', { timestamp: timestampStr })}`;
      if (desc.length > 4000) desc = desc.slice(0, 4000) + '…';
      return new MessageEmbed()
        .setColor('#2f3136')
        .setTitle(`${emojis.bot.succes} ${await t('embed_title', { guild: guild.name })}`)
        .setDescription(desc)
        .setFooter({
          text: await t('embed_footer', { current: page + 1, total: maxPage + 1 }),
          iconURL: guild.iconURL({ dynamic: true }),
        });
    };

    const buildRow = async (page) => new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('back')
        .setLabel(await t('button_back'))
        .setStyle('PRIMARY')
        .setDisabled(page === 0),
      new MessageButton()
        .setCustomId('next')
        .setLabel(await t('button_next'))
        .setStyle('PRIMARY')
        .setDisabled(page === maxPage),
      new MessageButton()
        .setCustomId('close')
        .setLabel(await t('button_close'))
        .setStyle('DANGER'),
    );

    const menuMsg = await message.channel.send({
      embeds: [await createEmbed(currentPage)],
      components: [await buildRow(currentPage)],
    });

    const filter = (i) => i.user.id === userId;
    const collector = menuMsg.createMessageComponentCollector({
      filter,
      time: MENU_DURATION,
    });

    // Store in active map
    activeMenus.set(userId, { menuMsg, userMsg: message, collector });

    collector.on('collect', async (interaction) => {
      if (interaction.customId === 'close') {
        collector.stop('closed');
        activeMenus.delete(userId);
        try { await interaction.deferUpdate(); } catch {}
        try { await menuMsg.delete(); } catch {}
        try { await message.delete(); } catch {}
        return;
      }

      if (interaction.customId === 'next' && currentPage < maxPage) currentPage++;
      if (interaction.customId === 'back' && currentPage > 0) currentPage--;

      await interaction.update({
        embeds: [await createEmbed(currentPage)],
        components: [await buildRow(currentPage)],
      });
    });

    collector.on('end', (_, reason) => {
      activeMenus.delete(userId);
      if (reason !== 'closed' && reason !== 'replaced') {
        menuMsg.edit({ components: [] }).catch(() => {});
        message.delete().catch(() => {});
      }
    });
  } catch (err) {
    console.error(err);
    await errorReply(message, `${emojis.bot.error} | ${await t('error_fetch', { user: message.member.displayName })}`, 8000);
  }
};
