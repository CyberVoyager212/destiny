const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const moment = require('moment');
const emojis = require('../emoji.json');
const activeMenus = new Map();

exports.help = {
  name: 'usermanage',
  usage: 'usermanage @user',
  description: 'User management menu with moderation actions',
  category: 'Moderation',
  cooldown: 3,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  const admins = (client.config && client.config.admins) || [];
  const ownerId = client.config && client.config.ownerId;
  
  // User selection
  let target = message.mentions.members.first();
  
  if (!target && args[0]) {
    target = message.guild.members.cache.get(args[0]);
    
    if (!target && /^\d{17,19}$/.test(args[0])) {
      try {
        target = await message.guild.members.fetch(args[0]);
      } catch (err) {}
    }
    
    if (!target) {
      target = message.guild.members.cache.find((m) => 
        m.user.username.toLowerCase() === args[0]?.toLowerCase() ||
        m.displayName.toLowerCase() === args[0]?.toLowerCase()
      );
    }
  }
  
  if (!target) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_no_target', { user: message.member.displayName })}`, 8000);
    return;
  }
  
  // Permissions
  const isAdmin = admins.includes(userId) || userId === ownerId;
  const hasBanPerm = message.member.permissions.has('BAN_MEMBERS');
  const hasKickPerm = message.member.permissions.has('KICK_MEMBERS');
  const hasTimeoutPerm = message.member.permissions.has('MODERATE_MEMBERS');
  const hasManageNicknames = message.member.permissions.has('MANAGE_NICKNAMES');
  const hasManageRoles = message.member.permissions.has('MANAGE_ROLES');
  
  if (!isAdmin && !hasBanPerm && !hasKickPerm && !hasTimeoutPerm) {
    await errorReply(message, `${emojis.bot.error} | ${await t('error_no_permission', { user: message.member.displayName })}`, 8000);
    return;
  }
  
  // Clean up existing menu
  if (activeMenus.has(userId)) {
    const oldMenu = activeMenus.get(userId);
    if (oldMenu.timeout) clearTimeout(oldMenu.timeout);
    if (oldMenu.collector) oldMenu.collector.stop();
    try {
      if (oldMenu.message) await oldMenu.message.delete().catch(() => {});
      if (oldMenu.commandMessage) await oldMenu.commandMessage.delete().catch(() => {});
    } catch (err) {}
    activeMenus.delete(userId);
  }
  
  await showUserMenu(client, message, target, { isAdmin, hasBanPerm, hasKickPerm, hasTimeoutPerm, hasManageNicknames, hasManageRoles });
};

async function showUserMenu(client, message, target, perms) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  const db = client.db;
  
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
  
  // Status map
  const statusMap = {
    online: await t('status_online'),
    idle: await t('status_idle'),
    dnd: await t('status_dnd'),
    offline: await t('status_offline'),
  };
  
  const presenceStatus = target.presence
    ? statusMap[target.presence.status] || await t('status_unknown')
    : await t('status_unknown');
  
  const roles = target.roles.cache
    .filter((r) => r.id !== message.guild.id)
    .map((r) => r.toString())
    .slice(0, 10)
    .join(', ') || await t('no_roles');
  
  const accountAge = moment.duration(moment().diff(moment(target.user.createdAt)));
  const accountAgeString = `${accountAge.years()}y ${accountAge.months()}m ${accountAge.days()}d`;
  
  // Get moderator notes
  const notes = (await db.get(`modNotes_${message.guild.id}_${target.id}`)) || [];
  const notesText = notes.length > 0 
    ? notes.slice(-3).map(n => `• ${n.note} - <@${n.admin}> (<t:${Math.floor(n.time / 1000)}:R>)`).join('\n')
    : await t('no_notes');
  
  const embed = new MessageEmbed()
    .setAuthor({
      name: `${target.user.tag}`,
      iconURL: target.user.displayAvatarURL({ dynamic: true })
    })
    .setTitle(await t('embed_title'))
    .setThumbnail(target.user.displayAvatarURL({ dynamic: true, size: 256 }))
    .setDescription(
      `${presenceStatus}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━`
    )
    .addFields(
      {
        name: await t('embed_id_title'),
        value: await t('embed_id_value', {
          id: target.id,
          created: Math.floor(target.user.createdTimestamp / 1000),
          age: accountAgeString
        }),
        inline: true
      },
      {
        name: await t('embed_server_title'),
        value: await t('embed_server_value', {
          joined: Math.floor(target.joinedTimestamp / 1000),
          roleCount: target.roles.cache.size - 1,
          isOwner: target.id === message.guild.ownerId ? await t('yes') : await t('no')
        }),
        inline: true
      },
      {
        name: await t('embed_roles_title'),
        value: roles.length > 1024 ? roles.substring(0, 1020) + '...' : roles,
        inline: false
      },
      {
        name: await t('embed_notes_title'),
        value: notesText,
        inline: false
      }
    )
    .setColor('#5865F2')
    .setFooter({
      text: await t('embed_footer', {
        minutes: Math.floor((5 * 60 * 1000 - (Date.now() % 1000)) / 60000),
        user: message.member.displayName
      }),
      iconURL: message.author.displayAvatarURL({ dynamic: true })
    })
    .setTimestamp();
  
  // Build button rows based on permissions
  const rows = [];
  
  // ROW 1: Admin Actions
  if (perms.isAdmin) {
    const adminRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('ky_botban')
        .setLabel(await t('button_botban'))
        .setEmoji('🚫')
        .setStyle('DANGER'),
      new MessageButton()
        .setCustomId('ky_vip')
        .setLabel(await t('button_vip'))
        .setEmoji('👑')
        .setStyle('SUCCESS'),
      new MessageButton()
        .setCustomId('ky_sendmessage')
        .setLabel(await t('button_sendmessage'))
        .setEmoji('📨')
        .setStyle('PRIMARY')
    );
    rows.push(adminRow);
  }
  
  // ROW 2: Ban Actions
  if (perms.hasBanPerm) {
    const banRow = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId('ky_ban')
        .setLabel(await t('button_ban'))
        .setEmoji('🔨')
        .setStyle('DANGER'),
      new MessageButton()
        .setCustomId('ky_softban')
        .setLabel(await t('button_softban'))
        .setEmoji('🧹')
        .setStyle('DANGER'),
      new MessageButton()
        .setCustomId('ky_invisban')
        .setLabel(await t('button_invisban'))
        .setEmoji('👻')
        .setStyle('SECONDARY'),
      new MessageButton()
        .setCustomId('ky_unban')
        .setLabel(await t('button_unban'))
        .setEmoji('✅')
        .setStyle('SUCCESS')
    );
    rows.push(banRow);
  }
  
  // ROW 3: Moderation Actions
  const modButtons = [];
  
  if (perms.hasKickPerm) {
    modButtons.push(
      new MessageButton()
        .setCustomId('ky_kick')
        .setLabel(await t('button_kick'))
        .setEmoji('👢')
        .setStyle('DANGER')
    );
  }
  
  if (perms.hasKickPerm) {
    modButtons.push(
      new MessageButton()
        .setCustomId('ky_warn')
        .setLabel(await t('button_warn'))
        .setEmoji('⚠️')
        .setStyle('SECONDARY')
    );
  }
  
  if (perms.hasTimeoutPerm) {
    modButtons.push(
      new MessageButton()
        .setCustomId('ky_mute')
        .setLabel(await t('button_mute'))
        .setEmoji('🔇')
        .setStyle('SECONDARY')
    );
  }
  
  if (modButtons.length > 0) {
    const modRow = new MessageActionRow().addComponents(modButtons);
    rows.push(modRow);
  }
  
  // ROW 4: NEW FEATURES - User Management
  const userMgmtButtons = [];
  
  if (perms.hasManageNicknames) {
    userMgmtButtons.push(
      new MessageButton()
        .setCustomId('ky_nickname')
        .setLabel(await t('button_nickname'))
        .setEmoji('📝')
        .setStyle('PRIMARY')
    );
  }
  
  if (perms.hasManageRoles) {
    userMgmtButtons.push(
      new MessageButton()
        .setCustomId('ky_roles')
        .setLabel(await t('button_roles'))
        .setEmoji('🏷️')
        .setStyle('PRIMARY')
    );
  }
  
  if (perms.hasKickPerm) {
    userMgmtButtons.push(
      new MessageButton()
        .setCustomId('ky_notes')
        .setLabel(await t('button_notes'))
        .setEmoji('📋')
        .setStyle('PRIMARY')
    );
  }
  
  if (userMgmtButtons.length > 0) {
    const userMgmtRow = new MessageActionRow().addComponents(userMgmtButtons);
    rows.push(userMgmtRow);
  }
  
  // ROW LAST: Close Button
  const closeRow = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('ky_close')
      .setLabel(await t('button_close'))
      .setEmoji('❌')
      .setStyle('DANGER')
  );
  rows.push(closeRow);
  
  const menuMsg = await message.channel.send({ embeds: [embed], components: rows });
  
  const collector = menuMsg.createMessageComponentCollector({
    filter: i => i.user.id === userId,
    time: 5 * 60 * 1000
  });
  
  collector.on('collect', async (interaction) => {
    await interaction.deferUpdate().catch(() => {});
    
    const cid = interaction.customId;
    
    if (cid === 'ky_close') {
      collector.stop();
      try {
        await menuMsg.delete();
        await message.delete();
      } catch (e) {}
      return;
    }
    
    // Existing flows
    if (cid === 'ky_botban') await botbanFlow(client, message, interaction, target, menuMsg);
    else if (cid === 'ky_sendmessage') await sendMessageFlow(client, message, interaction, target);
    else if (cid === 'ky_vip') await vipFlow(client, message, interaction, target);
    else if (cid === 'ky_ban') await banFlow(client, message, interaction, target, menuMsg);
    else if (cid === 'ky_invisban') await invisbanFlow(client, message, interaction, target, menuMsg);
    else if (cid === 'ky_softban') await softbanFlow(client, message, interaction, target, menuMsg);
    else if (cid === 'ky_unban') await unbanFlow(client, message, interaction, target);
    else if (cid === 'ky_kick') await kickFlow(client, message, interaction, target, menuMsg);
    else if (cid === 'ky_warn') await warnFlow(client, message, interaction, target);
    else if (cid === 'ky_mute') await muteFlow(client, message, interaction, target);
    // NEW FEATURES
    else if (cid === 'ky_nickname') await nicknameFlow(client, message, interaction, target);
    else if (cid === 'ky_roles') await rolesFlow(client, message, interaction, target);
    else if (cid === 'ky_notes') await notesFlow(client, message, interaction, target);
  });
  
  collector.on('end', () => {
    activeMenus.delete(userId);
    message.delete().catch(() => {});
    menuMsg.delete().catch(() => {});
  });
  
  const deleteTimeout = setTimeout(() => {
    collector.stop();
  }, 5 * 60 * 1000);
  
  activeMenus.set(userId, {
    message: menuMsg,
    commandMessage: message,
    collector,
    timeout: deleteTimeout
  });
}

// ===== FLOW FUNCTIONS =====

async function botbanFlow(client, message, interaction, target, oldMenuMsg) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  const db = client.db;
  
  let botbans = (await db.get('botbans')) || [];
  
  if (botbans.includes(target.id)) {
    botbans = botbans.filter((id) => id !== target.id);
    await db.set('botbans', botbans);
    
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${await t('botban_removed', { user: target.user.tag })}`,
      ephemeral: true
    });
  } else {
    botbans.push(target.id);
    await db.set('botbans', botbans);
    
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${await t('botban_added', { user: target.user.tag })}`,
      ephemeral: true
    });
  }
}

async function sendMessageFlow(client, message, interaction, target) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('dm_prompt', { user: target.user.tag })}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === userId;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const messageContent = inputMsg.content.trim();
  
  try {
    await target.send(messageContent);
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('dm_success', { user: target.user.tag })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('dm_error')}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function vipFlow(client, message, interaction, target) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  const db = client.db;
  const vipData = await db.get(`vips.${target.id}`);
  
  if (vipData && vipData.expiresAt && vipData.expiresAt > Date.now()) {
    await db.delete(`vips.${target.id}`);
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${await t('vip_removed', { user: target.user.tag })}`,
      ephemeral: true
    });
  } else {
    await interaction.followUp({
      content: `${emojis.bot.succes} | ${await t('vip_prompt')}`,
      ephemeral: true
    });
    
    const filter = m => m.author.id === userId;
    const collected = await message.channel.awaitMessages({
      filter,
      max: 1,
      time: 30000,
      errors: ['time']
    }).catch(() => null);
    
    if (!collected) {
      await interaction.followUp({
        content: `${emojis.bot.error} | ${await t('error_timeout')}`,
        ephemeral: true
      });
      return;
    }
    
    const inputMsg = collected.first();
    const durationStr = inputMsg.content.trim();
    
    // Support both Turkish and English units
    const match = durationStr.match(/^(\d+)(g|d|s|h|w)$/i);
    if (!match) {
      const errMsg = await message.channel.send(
        `${emojis.bot.error} | ${await t('vip_invalid_format')}`
      );
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
      return;
    }
    
    const value = parseInt(match[1]);
    const unit = match[2].toLowerCase();
    
    const msInHour = 60 * 60 * 1000;
    const msInDay = 24 * msInHour;
    const msInWeek = 7 * msInDay;
    
    let durationMs = 0;
    if (unit === 's' || unit === 'h') durationMs = value * msInHour;
    else if (unit === 'g' || unit === 'd') durationMs = value * msInDay;
    else if (unit === 'w') durationMs = value * msInWeek;
    
    const expiresAt = Date.now() + durationMs;
    await db.set(`vips.${target.id}`, {
      expiresAt,
      addedAt: Date.now(),
      tag: target.user.tag
    });
    
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('vip_success', { user: target.user.tag, expires: Math.floor(expiresAt / 1000) })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function banFlow(client, message, interaction, target, oldMenuMsg) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('ban_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === userId;
  const collected = await message.channel.awaitMessages({ filter, max: 1, time: 30000, errors: ['time'] }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({ content: `${emojis.bot.error} | ${await t('error_timeout')}`, ephemeral: true });
    return;
  }
  
  const inputMsg = collected.first();
  const reason = inputMsg.content.trim() || 'No reason specified';
  
  try {
    const dmEmbed = new MessageEmbed()
      .setTitle(await t('ban_dm_title'))
      .setDescription(await t('ban_dm_description', { server: message.guild.name, reason }))
      .setColor('#F04747')
      .setTimestamp();
    await target.send({ embeds: [dmEmbed] }).catch(() => {});
    
    await target.ban({ reason });
    
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('ban_success', { user: target.user.tag, reason })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    
    oldMenuMsg.delete().catch(() => {});
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('ban_error', { error: err.message })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function invisbanFlow(client, message, interaction, target, oldMenuMsg) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('invisban_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const reason = inputMsg.content.trim() || await t('reason_unspecified');
  
  const bannedRoleName = await t('banned_role_name');
  let banRole = message.guild.roles.cache.find((r) => r.name === bannedRoleName);
  
  if (!banRole) {
    try {
      banRole = await message.guild.roles.create({
        name: bannedRoleName,
        color: 'BLACK',
        permissions: [],
      });
      
      for (const channel of message.guild.channels.cache.values()) {
        await channel.permissionOverwrites.create(banRole, {
          SEND_MESSAGES: false,
          CONNECT: false,
        }).catch(() => {});
      }
    } catch (err) {
      const errMsg = await message.channel.send(
        `${emojis.bot.error} | ${await t('invisban_role_error')}`
      );
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
      return;
    }
  }
  
  try {
    await target.roles.set([banRole]);
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('invisban_success', { user: target.user.tag, reason })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    
    oldMenuMsg.delete().catch(() => {});
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('invisban_perm_error')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function softbanFlow(client, message, interaction, target, oldMenuMsg) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('softban_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const reason = inputMsg.content.trim() || await t('reason_unspecified');
  
  if (!target.bannable) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('softban_not_bannable')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  let invite = await message.channel.createInvite({ maxAge: 0, maxUses: 1 }).catch(() => null);
  
  try {
    await target.send(
      await t('softban_dm', {
        user: target.user.tag,
        reason,
        invite: invite?.url || await t('no'),
      })
    ).catch(() => {});
    
    await message.guild.members.ban(target, { reason, days: 7 });
    await message.guild.members.unban(target.id);
    
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('softban_success', { user: target.user.tag })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    
    oldMenuMsg.delete().catch(() => {});
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('softban_error', { error: err.message })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function unbanFlow(client, message, interaction, target) {
  const t = async (key, placeholders = {}) => await getLang(message.author.id, 'usermanage', key, placeholders);
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('unban_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const userId = inputMsg.content.trim();
  
  try {
    await message.guild.members.unban(userId);
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('unban_success', { id: userId })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('unban_error')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function kickFlow(client, message, interaction, target, oldMenuMsg) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('kick_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const reason = inputMsg.content.trim() || await t('reason_unspecified');
  
  if (!target.kickable) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('kick_not_kickable')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  try {
    await target.kick(reason);
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('kick_success', { user: target.user.tag, reason })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    
    oldMenuMsg.delete().catch(() => {});
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('kick_error', { error: err.message })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function warnFlow(client, message, interaction, target) {
  const db = client.db;
  const t = async (key, placeholders = {}) => await getLang(message.author.id, 'usermanage', key, placeholders);
  
  if (target.user.bot) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('warn_bot_error')}`,
      ephemeral: true
    });
    return;
  }
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('warn_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const reason = inputMsg.content.trim() || await t('reason_unspecified');
  
  let warnings = (await db.get(`warnings_${message.guild.id}_${target.id}`)) || [];
  warnings.push({ admin: message.author.id, reason, time: Date.now() });
  await db.set(`warnings_${message.guild.id}_${target.id}`, warnings);
  
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('warn_success', { user: target.user.tag, count: warnings.length })}`
  );
  
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
  
  if (warnings.length >= 5) {
    try {
      const list = warnings
        .map((w, i) =>
          `**${i + 1}.** <@${w.admin}> — ${w.reason} (${new Date(w.time).toLocaleString()})`
        )
        .join('\n');
      
      await target.send(
        await t('warn_ban_dm', { list })
      ).catch(() => {});
      
      await target.ban({ reason: await t('warn_ban_reason') });
      await db.delete(`warnings_${message.guild.id}_${target.id}`);
      
      message.channel.send(
        `${emojis.bot.succes} | ${await t('warn_ban_success', { user: target.user.tag })}`
      );
    } catch (e) {
      console.error('Warn->ban hatası:', e);
    }
  }
}

async function muteFlow(client, message, interaction, target) {
  const t = async (key, placeholders = {}) => await getLang(message.author.id, 'usermanage', key, placeholders);
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('mute_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const minutes = parseInt(inputMsg.content.trim()) || 5;
  
  if (minutes < 1 || minutes > 1440) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('mute_invalid_range')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  try {
    await target.timeout(
      minutes * 60 * 1000,
      await t('mute_timeout_reason', { minutes, by: message.member.displayName })
    );
    
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('mute_success', { user: target.user.tag, minutes })}`
    );
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('mute_error', { error: err.message })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

// ===== NEW FEATURE FLOWS =====

async function nicknameFlow(client, message, interaction, target) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('nickname_prompt', { user: target.user.tag })}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === userId;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 30000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const newNickname = inputMsg.content.trim();
  
  try {
    if (newNickname.toLowerCase() === 'reset') {
      await target.setNickname(null);
      const successMsg = await message.channel.send(
        `${emojis.bot.succes} | ${await t('nickname_reset', { user: target.user.tag })}`
      );
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        successMsg.delete().catch(() => {});
      }, 8000);
    } else {
      await target.setNickname(newNickname);
      const successMsg = await message.channel.send(
        `${emojis.bot.succes} | ${await t('nickname_success', { user: target.user.tag, nickname: newNickname })}`
      );
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        successMsg.delete().catch(() => {});
      }, 8000);
    }
  } catch (err) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('nickname_error', { error: err.message })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
}

async function rolesFlow(client, message, interaction, target) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('roles_prompt')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === userId;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 60000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const parts = inputMsg.content.trim().split(/\s+/);
  const action = parts[0]?.toLowerCase();
  
  // List roles
  if (action === 'list') {
    const roles = target.roles.cache
      .filter(r => r.id !== message.guild.id)
      .sort((a, b) => b.position - a.position)
      .map(r => `${r.toString()} (${r.id})`)
      .join('\n') || await t('no_roles');
    
    const embed = new MessageEmbed()
      .setTitle(await t('roles_list_title'))
      .setDescription(roles.length > 2048 ? roles.substring(0, 2045) + '...' : roles)
      .setColor('#5865F2')
      .setTimestamp();
    
    const listMsg = await message.channel.send({ embeds: [embed] });
    
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      listMsg.delete().catch(() => {});
    }, 30000);
    return;
  }
  
  // Add/Remove role
  if ((action === 'add' || action === 'remove') && parts.length > 1) {
    const roleQuery = parts.slice(1).join(' ');
    let role;
    
    // Find role by ID, mention, or name
    if (/^\d{17,19}$/.test(roleQuery)) {
      role = message.guild.roles.cache.get(roleQuery);
    } else if (roleQuery.startsWith('<@&') && roleQuery.endsWith('>')) {
      role = message.guild.roles.cache.get(roleQuery.slice(3, -1));
    } else {
      role = message.guild.roles.cache.find(r => 
        r.name.toLowerCase() === roleQuery.toLowerCase()
      );
    }
    
    if (!role) {
      const errMsg = await message.channel.send(
        `${emojis.bot.error} | ${await t('roles_not_found')}`
      );
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
      return;
    }
    
    try {
      if (action === 'add') {
        await target.roles.add(role);
        const successMsg = await message.channel.send(
          `${emojis.bot.succes} | ${await t('roles_add_success', { role: role.toString(), user: target.user.tag })}`
        );
        setTimeout(() => {
          inputMsg.delete().catch(() => {});
          successMsg.delete().catch(() => {});
        }, 8000);
      } else {
        await target.roles.remove(role);
        const successMsg = await message.channel.send(
          `${emojis.bot.succes} | ${await t('roles_remove_success', { role: role.toString(), user: target.user.tag })}`
        );
        setTimeout(() => {
          inputMsg.delete().catch(() => {});
          successMsg.delete().catch(() => {});
        }, 8000);
      }
    } catch (err) {
      const errMsg = await message.channel.send(
        `${emojis.bot.error} | ${await t('roles_error', { error: err.message })}`
      );
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
    }
  }
}

async function notesFlow(client, message, interaction, target) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'usermanage', key, placeholders);
  const db = client.db;
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('notes_prompt', { user: target.user.tag })}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === userId;
  const collected = await message.channel.awaitMessages({
    filter,
    max: 1,
    time: 60000,
    errors: ['time']
  }).catch(() => null);
  
  if (!collected) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('error_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const noteText = inputMsg.content.trim();
  
  if (noteText.toLowerCase() === 'list') {
    // Show all notes
    const notes = (await db.get(`modNotes_${message.guild.id}_${target.id}`)) || [];
    
    if (notes.length === 0) {
      const embed = new MessageEmbed()
        .setTitle(await t('notes_list_title', { user: target.user.tag }))
        .setDescription(await t('no_notes'))
        .setColor('#5865F2')
        .setTimestamp();
      
      const listMsg = await message.channel.send({ embeds: [embed] });
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        listMsg.delete().catch(() => {});
      }, 15000);
      return;
    }
    
    const notesList = notes.map((n, i) => 
      `**${i + 1}.** ${n.note}\n└ <@${n.admin}> • <t:${Math.floor(n.time / 1000)}:R>`
    ).join('\n\n');
    
    const embed = new MessageEmbed()
      .setTitle(await t('notes_list_title', { user: target.user.tag }))
      .setDescription(notesList.length > 2048 ? notesList.substring(0, 2045) + '...' : notesList)
      .setColor('#5865F2')
      .setTimestamp();
    
    const listMsg = await message.channel.send({ embeds: [embed] });
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      listMsg.delete().catch(() => {});
    }, 30000);
    return;
  }
  
  // Add note
  let notes = (await db.get(`modNotes_${message.guild.id}_${target.id}`)) || [];
  notes.push({
    note: noteText,
    admin: userId,
    time: Date.now()
  });
  await db.set(`modNotes_${message.guild.id}_${target.id}`, notes);
  
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('notes_success', { user: target.user.tag })}`
  );
  
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
}
