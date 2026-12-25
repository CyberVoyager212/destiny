const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

// Track active menus
const activeMenus = new Map();

module.exports.help = {
  name: 'commandrestrict',
  usage: 'commandrestrict',
  description: 'Manage channel and server command restrictions from menu',
  category: 'Bot',
  cooldown: 5,
  permissions: ['ADMINISTRATOR'],
  extraFields: [
    {
      name: 'Behaviors',
      value: 'delete, warn, warn_then_delete',
      inline: false,
    },
  ],
};

module.exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  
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
  
  await showMainMenu(client, message);
};

async function showMainMenu(client, message) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'commandrestrict', key, placeholders);
  
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
  const db = client.db;
  
  const allKeys = await db.all();
  const restrictions = allKeys.filter(item => 
    item.id.startsWith(`kkRule_`) && item.id.includes(guildId)
  ).length;
  
  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('embed_title')}`)
    .setDescription(await t('embed_description', { count: restrictions, timestamp: deleteTimestamp }))
    .setColor('BLUE')
    .setTimestamp();
  
  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('kk_restrict')
      .setLabel(await t('button_restrict'))
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('kk_allow')
      .setLabel(await t('button_allow'))
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('kk_behavior')
      .setLabel(await t('button_behavior'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('kk_reset')
      .setLabel(await t('button_reset'))
      .setStyle('SECONDARY')
      .setDisabled(restrictions === 0)
  );
  
  const menuMsg = await message.channel.send({ embeds: [embed], components: [row] });
  
  const collector = menuMsg.createMessageComponentCollector({
    filter: i => i.user.id === userId,
    time: 5 * 60 * 1000
  });
  
  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'kk_restrict') {
      await interaction.deferUpdate();
      await restrictFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'kk_allow') {
      await interaction.deferUpdate();
      await allowFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'kk_behavior') {
      await interaction.deferUpdate();
      await behaviorFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'kk_reset') {
      await interaction.deferUpdate();
      await resetFlow(client, message, interaction, menuMsg);
    }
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

async function restrictFlow(client, message, interaction, oldMenuMsg) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const db = client.db;
  const t = async (key, placeholders = {}) => await getLang(userId, 'commandrestrict', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('prompt_restrict')}`,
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
  
  if (parts.length < 2) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_format')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  const scopeRaw = parts[0].toLowerCase();
  const scope = (scopeRaw === 'sunucu' || scopeRaw === 'server' || scopeRaw === 'guild') ? 'guild' : 'channel';
  const target = parts.slice(1).join(' ').toLowerCase();
  const channelId = message.channel.id;
  
  const ruleKey = scope === 'guild' 
    ? `kkRule_guild_${guildId}`
    : `kkRule_channel_${guildId}_${channelId}`;
  
  if (target === '#hepsi#' || target === 'hepsi' || target === '#all#' || target === 'all') {
    await db.set(ruleKey, { mode: 'all', commands: [], categories: [] });
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success_restrict_all', { scope: await t(`scope_${scope}`) })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  } else {
    await db.set(ruleKey, { mode: 'block', commands: [target], categories: [] });
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success_restrict_command', { command: target, scope: await t(`scope_${scope}`) })}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
  }
  
  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function allowFlow(client, message, interaction, oldMenuMsg) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const db = client.db;
  const t = async (key, placeholders = {}) => await getLang(userId, 'commandrestrict', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('prompt_allow')}`,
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
  
  if (parts.length < 2) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_format')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  const scopeRaw = parts[0].toLowerCase();
  const scope = (scopeRaw === 'sunucu' || scopeRaw === 'server' || scopeRaw === 'guild') ? 'guild' : 'channel';
  const channelId = message.channel.id;
  
  const ruleKey = scope === 'guild' 
    ? `kkRule_guild_${guildId}`
    : `kkRule_channel_${guildId}_${channelId}`;
  
  await db.delete(ruleKey);
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('success_allow', { scope: await t(`scope_${scope}`) })}`
  );
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
  
  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function behaviorFlow(client, message, interaction, oldMenuMsg) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const db = client.db;
  const t = async (key, placeholders = {}) => await getLang(userId, 'commandrestrict', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('prompt_behavior')}`,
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
  
  if (parts.length < 2) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_behavior_format')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  const scopeRaw = parts[0].toLowerCase();
  const scope = (scopeRaw === 'sunucu' || scopeRaw === 'server' || scopeRaw === 'guild') ? 'guild' : 'channel';
  const behaviorRaw = parts[1].toLowerCase();
  const channelId = message.channel.id;
  
  // Support both Turkish and English behavior names
  const behaviorMap = {
    'delete': 'delete',
    'sil': 'delete',
    'uyar': 'warn',
    'warn': 'warn',
    'uyar_sonra_sil': 'warn_then_delete',
    'warn_then_delete': 'warn_then_delete'
  };
  
  const behavior = behaviorMap[behaviorRaw];
  
  if (!behavior) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_invalid_behavior')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }
  
  const behaviorKey = scope === 'guild'
    ? `kkBehavior_guild_${guildId}`
    : `kkBehavior_channel_${guildId}_${channelId}`;
  
  await db.set(behaviorKey, behavior);
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('success_behavior', { scope: await t(`scope_${scope}`), behavior })}`
  );
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
  
  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function resetFlow(client, message, interaction, oldMenuMsg) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const db = client.db;
  const t = async (key, placeholders = {}) => await getLang(userId, 'commandrestrict', key, placeholders);
  
  const rows = (await db.all()) || [];
  const toDelete = rows
    .map((r) => r && r.id)
    .filter(Boolean)
    .filter(
      (id) =>
        id.startsWith(`kkRule_channel_${guildId}_`) ||
        id.startsWith(`kkRule_${guildId}_`) ||
        id === `kkRule_guild_${guildId}` ||
        id.startsWith(`kkBehavior_channel_${guildId}_`) ||
        id === `kkBehavior_guild_${guildId}` ||
        id.startsWith(`aiKapali_channel_${guildId}_`) ||
        id === `aiKapali_guild_${guildId}` ||
        id.startsWith(`botKapali_channel_${guildId}_`) ||
        id === `botKapali_guild_${guildId}`,
    );
  
  for (const id of toDelete) {
    try {
      await db.delete(id);
    } catch {}
  }
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('success_reset')}`,
    ephemeral: true
  });
  
  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}
