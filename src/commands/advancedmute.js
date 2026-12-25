const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { QuickDB } = require('quick.db');
const db = new QuickDB();
const emojis = require('../emoji.json');

// Aktif menüleri takip et
const activeMenus = new Map();

exports.help = {
  name: 'advancedmute',
  aliases: ['amute'],
  usage: 'advancedmute [duration]',
  description:
    'Authorized: Advanced mute menu | Unauthorized: Shows own mute duration',
  category: 'Moderation',
  cooldown: 5,
  extraFields: [
    {
      name: 'Authorized',
      value: '🔇 Mute | 🔊 Unmute | ⏱️ Check Time | 🗑️ Remove System',
      inline: false,
    },
  ],
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const guild = message.guild;
  const admins = (client.config && client.config.admins) || [];
  const ownerId = client.config && client.config.ownerId;
  const userLang = await getUserLang(userId);
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'advancedmute', key, placeholders);

  // Yetkili kontrolü
  const isAdmin = admins.includes(userId) || userId === ownerId;
  const hasPerms =
    message.member.permissions.has('MANAGE_ROLES') ||
    message.member.permissions.has('ADMINISTRATOR');
  const isAuthorized = isAdmin || hasPerms;

  // YETKISIZ KULLANICI
  if (!isAuthorized) {
    if (args.length > 0) {
      const end = await db.get(`mute_end_${guild.id}_${userId}`);

      if (!end) {
        await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_not_muted')}`,
          8000,
        );
        return;
      }

      const now = Date.now();
      if (now >= end) {
        await errorReply(
          message,
          `${emojis.bot.succes} | ${await t('success_expired')}`,
          8000,
        );
        return;
      }

      const timestamp = Math.floor(end / 1000);
      const timeMsg = await message.channel.send(
        `${emojis.bot.succes} | ${await t('info_time_remaining', { timestamp })}`,
      );

      setTimeout(() => {
        message.delete().catch(() => {});
        timeMsg.delete().catch(() => {});
      }, 8000);
      return;
    }

    return;
  }

  // YETKİLİ KULLANICI
  if (activeMenus.has(userId)) {
    const oldMenu = activeMenus.get(userId);
    if (oldMenu.timeout) clearTimeout(oldMenu.timeout);
    if (oldMenu.collector) oldMenu.collector.stop();
    try {
      if (oldMenu.message) await oldMenu.message.delete().catch(() => {});
      if (oldMenu.commandMessage)
        await oldMenu.commandMessage.delete().catch(() => {});
    } catch (err) {}
    activeMenus.delete(userId);
  }

  await showMainMenu(client, message, userLang);
};

async function showMainMenu(client, message, userLang) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'advancedmute', key, placeholders);

  const muteRole = message.guild.roles.cache.find((r) => r.name === 'mute');
  const muteChannel = message.guild.channels.cache.find(
    (c) => c.name === 'muted-only',
  );
  const isSetup = !!(muteRole && muteChannel);

  const mutedCount = muteRole
    ? message.guild.members.cache.filter((m) => m.roles.cache.has(muteRole.id))
        .size
    : 0;

  const statusText = isSetup
    ? await t('status_setup')
    : await t('status_not_setup');
  let details = '';
  if (isSetup) {
    details = `${await t('menu_role', { role: muteRole })}\n${await t('menu_channel', { channel: muteChannel })}\n\n`;
  }

  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('menu_title')}`)
    .setDescription(
      await t('menu_description', {
        status: statusText,
        count: mutedCount,
        details,
        timestamp: deleteTimestamp,
      }),
    )
    .setColor(isSetup ? 'DARK_GREY' : 'RED')
    .setTimestamp();

  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('mute_user')
      .setLabel(await t('button_mute'))
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('mute_unmute')
      .setLabel(await t('button_unmute'))
      .setStyle('SUCCESS')
      .setDisabled(mutedCount === 0),
    new MessageButton()
      .setCustomId('mute_check')
      .setLabel(await t('button_check'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('mute_remove')
      .setLabel(await t('button_remove'))
      .setStyle('SECONDARY')
      .setDisabled(!isSetup),
  );

  const menuMsg = await message.channel.send({
    embeds: [embed],
    components: [row],
  });

  const collector = menuMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === userId,
    time: 5 * 60 * 1000,
  });

  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'mute_user') {
      await interaction.deferUpdate();
      await muteUserFlow(client, message, interaction, menuMsg, userLang);
    } else if (interaction.customId === 'mute_unmute') {
      await interaction.deferUpdate();
      await unmuteUserFlow(client, message, interaction, menuMsg, userLang);
    } else if (interaction.customId === 'mute_check') {
      await interaction.deferUpdate();
      await checkMuteFlow(client, message, interaction, userLang);
    } else if (interaction.customId === 'mute_remove') {
      await interaction.deferUpdate();
      await removeSystemFlow(client, message, interaction, menuMsg, userLang);
    }
  });

  collector.on('end', () => {
    activeMenus.delete(userId);
    message.delete().catch(() => {});
    menuMsg.delete().catch(() => {});
  });

  const deleteTimeout = setTimeout(
    () => {
      collector.stop();
    },
    5 * 60 * 1000,
  );

  activeMenus.set(userId, {
    message: menuMsg,
    commandMessage: message,
    collector,
    timeout: deleteTimeout,
  });
}

async function muteUserFlow(
  client,
  message,
  interaction,
  oldMenuMsg,
  userLang,
) {
  const guild = message.guild;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'advancedmute', key, placeholders);

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('mute_prompt')}`,
    ephemeral: true,
  });

  const filter = (m) => m.author.id === message.author.id;
  const collected = await message.channel
    .awaitMessages({
      filter,
      max: 1,
      time: 60000,
      errors: ['time'],
    })
    .catch(() => null);

  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('mute_timeout')}`,
      ephemeral: true,
    });
    return;
  }

  const inputMsg = collected.first();
  const parts = inputMsg.content.trim().split(/\s+/);

  if (parts.length < 2) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('mute_invalid_format')}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  const targetArg = parts[0];
  const minutes = parseInt(parts[1]);
  const member =
    inputMsg.mentions.members.first() ||
    guild.members.cache.get(targetArg) ||
    guild.members.cache.find((m) => m.user.username === targetArg);

  if (!member) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('mute_user_not_found')}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  if (!minutes || minutes < 1 || minutes > 1440) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('mute_invalid_duration')}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  let muteRole = guild.roles.cache.find((r) => r.name === 'mute');
  if (!muteRole) {
    muteRole = await guild.roles.create({
      name: 'mute',
      permissions: [],
      reason: 'Otomatik mute rolü',
    });

    for (const c of guild.channels.cache.values()) {
      if (
        c.name !== 'muted-only' &&
        (c.type === 'GUILD_TEXT' || c.type === 'GUILD_VOICE')
      ) {
        await c.permissionOverwrites
          .edit(muteRole, {
            VIEW_CHANNEL: false,
            SEND_MESSAGES: false,
            ADD_REACTIONS: false,
            SPEAK: false,
            CONNECT: false,
          })
          .catch(() => {});
      }
    }
  }

  let muteChannel = guild.channels.cache.find((c) => c.name === 'muted-only');
  if (!muteChannel) {
    muteChannel = await guild.channels
      .create('muted-only', {
        type: 'GUILD_TEXT',
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: ['VIEW_CHANNEL'] },
          {
            id: muteRole.id,
            allow: ['VIEW_CHANNEL', 'SEND_MESSAGES', 'READ_MESSAGE_HISTORY'],
          },
        ],
      })
      .catch(() => null);
  }

  const now = Date.now();
  const endTimestamp = now + minutes * 60000;

  const currentRoles = member.roles.cache
    .filter((r) => r.id !== guild.id && r.id !== muteRole.id)
    .map((r) => r.id);

  await db.set(`mute_roles_${guild.id}_${member.id}`, currentRoles);
  await db.set(`mute_end_${guild.id}_${member.id}`, endTimestamp);
  await member.roles.set([muteRole.id]);

  const timestampEnd = Math.floor(endTimestamp / 1000);
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('mute_success', {
      user: member.user.tag,
      duration: minutes,
      timestamp: timestampEnd,
    })}`,
  );

  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);

  setTimeout(
    async () => {
      const checkEnd = await db.get(`mute_end_${guild.id}_${member.id}`);
      if (checkEnd && Date.now() >= checkEnd) {
        const oldRoles =
          (await db.get(`mute_roles_${guild.id}_${member.id}`)) || [];
        await member.roles.set(oldRoles).catch(() => {});
        await db.delete(`mute_roles_${guild.id}_${member.id}`);
        await db.delete(`mute_end_${guild.id}_${member.id}`);
      }
    },
    minutes * 60000 + 5000,
  );

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message, userLang);
}

async function unmuteUserFlow(
  client,
  message,
  interaction,
  oldMenuMsg,
  userLang,
) {
  const guild = message.guild;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'advancedmute', key, placeholders);

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('unmute_prompt')}`,
    ephemeral: true,
  });

  const filter = (m) => m.author.id === message.author.id;
  const collected = await message.channel
    .awaitMessages({
      filter,
      max: 1,
      time: 60000,
      errors: ['time'],
    })
    .catch(() => null);

  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('unmute_timeout')}`,
      ephemeral: true,
    });
    return;
  }

  const inputMsg = collected.first();
  const targetArg = inputMsg.content.trim();
  const member =
    inputMsg.mentions.members.first() ||
    guild.members.cache.get(targetArg) ||
    guild.members.cache.find((m) => m.user.username === targetArg);

  if (!member) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('unmute_user_not_found')}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  const oldRoles = (await db.get(`mute_roles_${guild.id}_${member.id}`)) || [];
  if (oldRoles.length === 0) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('unmute_not_muted', { user: member.user.tag })}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  await member.roles.set(oldRoles).catch(() => {});
  await db.delete(`mute_roles_${guild.id}_${member.id}`);
  await db.delete(`mute_end_${guild.id}_${member.id}`);

  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('unmute_success', { user: member.user.tag })}`,
  );

  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message, userLang);
}

async function checkMuteFlow(client, message, interaction, userLang) {
  const guild = message.guild;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'advancedmute', key, placeholders);

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('check_prompt')}`,
    ephemeral: true,
  });

  const filter = (m) => m.author.id === message.author.id;
  const collected = await message.channel
    .awaitMessages({
      filter,
      max: 1,
      time: 60000,
      errors: ['time'],
    })
    .catch(() => null);

  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('check_timeout')}`,
      ephemeral: true,
    });
    return;
  }

  const inputMsg = collected.first();
  const targetArg = inputMsg.content.trim();
  const member =
    inputMsg.mentions.members.first() || guild.members.cache.get(targetArg);

  if (!member) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('check_user_not_found')}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  const end = await db.get(`mute_end_${guild.id}_${member.id}`);
  if (!end) {
    await errorReply(
      message,
      `${emojis.bot.error} | ${await t('check_not_muted', { user: member.user.tag })}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  const now = Date.now();
  if (now >= end) {
    await errorReply(
      message,
      `${emojis.bot.succes} | ${await t('check_expired', { user: member.user.tag })}`,
      8000,
    );
    inputMsg.delete().catch(() => {});
    return;
  }

  const timestamp = Math.floor(end / 1000);
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('check_result', { user: member.user.tag, timestamp })}`,
  );

  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
}

async function removeSystemFlow(
  client,
  message,
  interaction,
  oldMenuMsg,
  userLang,
) {
  const guild = message.guild;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'advancedmute', key, placeholders);

  const muteRole = guild.roles.cache.find((r) => r.name === 'mute');
  const muteChannel = guild.channels.cache.find((c) => c.name === 'muted-only');

  if (muteRole) {
    const mutedMembers = guild.members.cache.filter((m) =>
      m.roles.cache.has(muteRole.id),
    );

    for (const member of mutedMembers.values()) {
      const oldRoles = await db.get(`mute_roles_${guild.id}_${member.id}`);
      if (oldRoles) {
        await member.roles.set(oldRoles).catch(() => {});
        await db.delete(`mute_roles_${guild.id}_${member.id}`);
        await db.delete(`mute_end_${guild.id}_${member.id}`);
      }
    }

    await muteRole.delete().catch(() => {});
  }

  if (muteChannel) await muteChannel.delete().catch(() => {});

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('remove_success')}`,
    ephemeral: true,
  });

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message, userLang);
}
