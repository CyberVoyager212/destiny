const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
} = require('discord.js');
const { getUserLang, getLang, formatText } = require('../utils/helpers/languageHelper');
const { getUserPrefs, canonicalName, resolveCommand } = require('../utils/helpers/userPrefs');
const emojis = require('../emoji.json');

const activeMenus = new Map();
const MENU_TIME = 5 * 60 * 1000;
const INPUT_TIME = 60 * 1000;
const NAME_REGEX = /^[a-z0-9çğıöşüâîû_-]{1,20}$/;

function cleanInput(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)[0]
    .replace(/^[^a-z0-9çğıöşüâîû_-]+/, '');
}

exports.execute = async (client, message) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'userpreference', key, placeholders);

  if (activeMenus.has(userId)) {
    const old = activeMenus.get(userId);
    if (old.collector) old.collector.stop();
    try {
      if (old.menuMsg) await old.menuMsg.delete().catch(() => {});
    } catch (err) {}
    activeMenus.delete(userId);
  }

  const defaultPrefix = client.config?.prefix || '!';

  const buildEmbed = async () => {
    const prefs = await getUserPrefs(client.db, userId);
    const effPrefix = prefs.prefix || defaultPrefix;
    const expiry = Math.floor((Date.now() + MENU_TIME) / 1000);

    const disabledList = prefs.disabled.length
      ? prefs.disabled.map((n) => `\`${n}\``).join(', ')
      : await t('none');
    const renameList = Object.keys(prefs.renames).length
      ? Object.entries(prefs.renames)
          .map(([c, n]) => `\`${c}\` → \`${n}\``)
          .join('\n')
      : await t('none');

    return new MessageEmbed()
      .setTitle(`${emojis.bot.succes} | ${await t('embed_title')}`)
      .setDescription(
        formatText(await t('embed_desc'), { prefix: effPrefix }) +
          `\n\n> ${formatText(await t('menu_expiry'), { timestamp: `<t:${expiry}:R>` })}`
      )
      .addField(await t('field_prefix'), `\`${effPrefix}\``, true)
      .addField(
        await t('field_disabled', { count: prefs.disabled.length }),
        disabledList.length > 1024 ? disabledList.slice(0, 1020) + '…' : disabledList,
        true,
      )
      .addField(
        await t('field_renamed', { count: Object.keys(prefs.renames).length }),
        renameList.length > 1024 ? renameList.slice(0, 1020) + '…' : renameList,
        false,
      )
      .setColor('#3498DB')
      .setTimestamp();
  };

  const buildRows = async () => [
    new MessageActionRow().addComponents(
      new MessageButton().setCustomId('upref_rename').setLabel(await t('btn_rename')).setEmoji('🔤').setStyle('PRIMARY'),
      new MessageButton().setCustomId('upref_prefix').setLabel(await t('btn_prefix')).setEmoji('🔣').setStyle('PRIMARY'),
      new MessageButton().setCustomId('upref_disable').setLabel(await t('btn_disable')).setEmoji('🚫').setStyle('DANGER'),
      new MessageButton().setCustomId('upref_enable').setLabel(await t('btn_enable')).setEmoji('✅').setStyle('SUCCESS'),
    ),
    new MessageActionRow().addComponents(
      new MessageButton().setCustomId('upref_refresh').setLabel(await t('btn_refresh')).setEmoji('🔄').setStyle('SECONDARY'),
      new MessageButton().setCustomId('upref_close').setLabel(await t('btn_close')).setEmoji('❌').setStyle('DANGER'),
    ),
  ];

  const refreshMenu = async (interaction) => {
    await interaction
      .editReply({ embeds: [await buildEmbed()], components: await buildRows() })
      .catch(() => {});
  };

  const askInput = async (interaction, promptKey, placeholders = {}) => {
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${formatText(await t(promptKey), placeholders)}`,
      ephemeral: true,
    });
    const collected = await message.channel
      .awaitMessages({
        filter: (m) => m.author.id === userId,
        max: 1,
        time: INPUT_TIME,
      })
      .catch(() => null);
    const msg = collected?.first();
    if (msg) setTimeout(() => msg.delete().catch(() => {}), 4000);
    return msg ? msg.content : null;
  };

  const fail = async (interaction, key, placeholders = {}) => {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${formatText(await t(key), placeholders)}`,
      ephemeral: true,
    }).catch(() => {});
    await refreshMenu(interaction);
  };

  const savePrefs = async (prefs) => {
    await client.db.set(`upref_prefix_${userId}`, prefs.prefix);
    await client.db.set(`upref_disabled_${userId}`, prefs.disabled);
    await client.db.set(`upref_rename_${userId}`, prefs.renames);
  };

  const findOtherCommand = (typed, excludeCanonical) => {
    const term = String(typed || '').toLowerCase();
    for (const cmd of client.commands.values()) {
      const canon = canonicalName(cmd);
      if (canon === excludeCanonical) continue;
      const triggers = [canon, ...(cmd.help?.aliases || []).map((a) => String(a).toLowerCase())];
      if (triggers.includes(term)) return { cmd, canonical: canon };
    }
    return null;
  };

  // ---------- Flows ----------

  const flowRename = async (interaction) => {
    const raw1 = await askInput(interaction, 'prompt_rename_cmd');
    if (raw1 === null) return fail(interaction, 'error_timeout');
    const step1 = cleanInput(raw1);
    const found = resolveCommand(client, await getUserPrefs(client.db, userId), step1);
    if (!found) return fail(interaction, 'error_not_found', { cmd: step1 });

    const raw2 = await askInput(interaction, 'prompt_rename_new', { cmd: `\`${found.canonical}\`` });
    if (raw2 === null) return fail(interaction, 'error_timeout');
    const newName = cleanInput(raw2);
    if (!NAME_REGEX.test(newName)) return fail(interaction, 'error_invalid_name');
    if (newName === found.canonical) return fail(interaction, 'error_same_name');

    // Conflict: another command already owns this trigger
    const conflict = findOtherCommand(newName, found.canonical);
    if (conflict) {
      await runConflictFlow(interaction, found, conflict, newName);
      return;
    }

    const prefs = await getUserPrefs(client.db, userId);
    prefs.renames[found.canonical] = newName;
    await savePrefs(prefs);
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${formatText(await t('success_rename'), { cmd: found.canonical, name: newName })}`,
      ephemeral: true,
    }).catch(() => {});
    await refreshMenu(interaction);
  };

  const runConflictFlow = async (interaction, found, conflict, newName) => {
    const conflictMsg = await message.channel.send({
      embeds: [
        new MessageEmbed()
          .setTitle(`${emojis.bot.error} | ${formatText(await t('conflict_title'), { name: newName })}`)
          .setDescription(formatText(await t('conflict_desc'), { cmd: found.canonical, other: conflict.canonical }))
          .setColor('#E67E22')
          .setTimestamp(),
      ],
      components: [
        new MessageActionRow().addComponents(
          new MessageButton().setCustomId('upref_c_rename').setLabel(await t('btn_conflict_rename')).setEmoji('🔤').setStyle('PRIMARY'),
          new MessageButton().setCustomId('upref_c_disable').setLabel(await t('btn_conflict_disable')).setEmoji('🚫').setStyle('DANGER'),
          new MessageButton().setCustomId('upref_c_cancel').setLabel(await t('btn_conflict_cancel')).setEmoji('❌').setStyle('SECONDARY'),
        ),
      ],
    }).catch(() => null);
    if (!conflictMsg) return;

    const cCollector = conflictMsg.createMessageComponentCollector({
      filter: (i) => i.user.id === userId,
      time: INPUT_TIME,
    });

    cCollector.on('collect', async (ci) => {
      await ci.deferUpdate().catch(() => {});
      cCollector.stop();
      setTimeout(() => conflictMsg.delete().catch(() => {}), 4000);

      const prefs = await getUserPrefs(client.db, userId);

      if (ci.customId === 'upref_c_cancel') {
        await interaction.followUp({
          content: `${emojis.bot.error} | ${await t('error_cancelled')}`,
          ephemeral: true,
        }).catch(() => {});
        await refreshMenu(interaction);
        return;
      }

      if (ci.customId === 'upref_c_disable') {
        if (!prefs.disabled.includes(conflict.canonical)) {
          prefs.disabled.push(conflict.canonical);
        }
        prefs.renames[found.canonical] = newName;
        await savePrefs(prefs);
        await interaction.followUp({
          content: `${emojis.bot.succes} | ${formatText(await t('success_conflict_disable'), { other: conflict.canonical, cmd: found.canonical, name: newName })}`,
          ephemeral: true,
        }).catch(() => {});
        await refreshMenu(interaction);
        return;
      }

      // upref_c_rename: give the conflicting command a different name
      const rawOther = await askInput(ci, 'prompt_other_newname', { cmd: `\`${conflict.canonical}\`` });
      if (rawOther === null) {
        await interaction.followUp({
          content: `${emojis.bot.error} | ${await t('error_timeout')}`,
          ephemeral: true,
        }).catch(() => {});
        await refreshMenu(interaction);
        return;
      }
      const otherNew = cleanInput(rawOther);
      if (!NAME_REGEX.test(otherNew) || otherNew === newName) {
        await interaction.followUp({
          content: `${emojis.bot.error} | ${await t('error_invalid_name')}`,
          ephemeral: true,
        }).catch(() => {});
        await refreshMenu(interaction);
        return;
      }
      const stillConflict = findOtherCommand(otherNew, conflict.canonical);
      if (stillConflict) {
        await interaction.followUp({
          content: `${emojis.bot.error} | ${formatText(await t('error_not_found'), { cmd: otherNew })}`,
          ephemeral: true,
        }).catch(() => {});
        await refreshMenu(interaction);
        return;
      }
      prefs.renames[conflict.canonical] = otherNew;
      prefs.renames[found.canonical] = newName;
      await savePrefs(prefs);
      await interaction.followUp({
        content: `${emojis.bot.succes} | ${formatText(await t('success_conflict_rename'), { other: conflict.canonical, otherName: otherNew, cmd: found.canonical, name: newName })}`,
        ephemeral: true,
      }).catch(() => {});
      await refreshMenu(interaction);
    });

    cCollector.on('end', () => {
      conflictMsg.delete().catch(() => {});
    });
  };

  const flowPrefix = async (interaction) => {
    const prefs = await getUserPrefs(client.db, userId);
    const raw = await askInput(interaction, 'prompt_prefix', { prefix: prefs.prefix || defaultPrefix });
    if (raw === null) return fail(interaction, 'error_timeout');

    const val = String(raw).trim();
    if (/^(reset|default|kaldır|sil)$/i.test(val)) {
      prefs.prefix = null;
      await savePrefs(prefs);
      await interaction.followUp({
        content: `${emojis.bot.succes} | ${await t('success_prefix_reset')}`,
        ephemeral: true,
      }).catch(() => {});
      await refreshMenu(interaction);
      return;
    }
    if (!val || val.length > 5 || /\s/.test(val)) {
      return fail(interaction, 'error_prefix_invalid');
    }
    prefs.prefix = val;
    await savePrefs(prefs);
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${formatText(await t('success_prefix'), { prefix: val })}`,
      ephemeral: true,
    }).catch(() => {});
    await refreshMenu(interaction);
  };

  const flowDisable = async (interaction) => {
    const raw = await askInput(interaction, 'prompt_disable');
    if (raw === null) return fail(interaction, 'error_timeout');
    const step = cleanInput(raw);
    const found = resolveCommand(client, await getUserPrefs(client.db, userId), step);
    if (!found) return fail(interaction, 'error_not_found', { cmd: step });

    const prefs = await getUserPrefs(client.db, userId);
    if (prefs.disabled.includes(found.canonical)) {
      return fail(interaction, 'error_already_disabled', { cmd: found.canonical });
    }
    prefs.disabled.push(found.canonical);
    await savePrefs(prefs);
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${formatText(await t('success_disable'), { cmd: found.canonical })}`,
      ephemeral: true,
    }).catch(() => {});
    await refreshMenu(interaction);
  };

  const flowEnable = async (interaction) => {
    const raw = await askInput(interaction, 'prompt_enable');
    if (raw === null) return fail(interaction, 'error_timeout');
    const step = cleanInput(raw);
    const found = resolveCommand(client, await getUserPrefs(client.db, userId), step);
    if (!found) return fail(interaction, 'error_not_found', { cmd: step });

    const prefs = await getUserPrefs(client.db, userId);
    const idx = prefs.disabled.indexOf(found.canonical);
    if (idx === -1) {
      return fail(interaction, 'error_not_disabled', { cmd: found.canonical });
    }
    prefs.disabled.splice(idx, 1);
    await savePrefs(prefs);
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${formatText(await t('success_enable'), { cmd: found.canonical })}`,
      ephemeral: true,
    }).catch(() => {});
    await refreshMenu(interaction);
  };

  // ---------- Menu ----------

  const menuMsg = await message.channel.send({
    embeds: [await buildEmbed()],
    components: await buildRows(),
  });

  const collector = menuMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    time: MENU_TIME,
  });

  activeMenus.set(userId, { collector, menuMsg });

  collector.on('collect', async (interaction) => {
    if (typeof collector.resetTimer === 'function') {
      collector.resetTimer({ time: MENU_TIME });
    }
    await interaction.deferUpdate().catch(() => {});

    switch (interaction.customId) {
      case 'upref_rename':
        return flowRename(interaction);
      case 'upref_prefix':
        return flowPrefix(interaction);
      case 'upref_disable':
        return flowDisable(interaction);
      case 'upref_enable':
        return flowEnable(interaction);
      case 'upref_refresh':
        return refreshMenu(interaction);
      case 'upref_close':
        collector.stop();
        return menuMsg.delete().catch(() => {});
    }
  });

  collector.on('end', () => {
    activeMenus.delete(userId);
    menuMsg.delete().catch(() => {});
  });
};

exports.help = {
  name: 'userpreference',
  aliases: ['upreference', 'upref', 'uopt'],
  usage: 'userpreference',
  description: 'Personalize your command experience: rename commands, set your own prefix, or disable/enable commands for yourself.',
  category: 'User',
  cooldown: 5,
};
