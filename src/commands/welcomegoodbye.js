const { MessageEmbed, MessageActionRow, MessageSelectMenu, MessageButton } = require("discord.js");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require("../emoji.json");
const activeMenus = new Map();

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  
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
  const t = async (key, placeholders = {}) => await getLang(userId, 'welcomegoodbye', key, placeholders);

  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
  
  const currentConfig = await client.db.get(`welcomegoodbye_${guildId}`);
  const isEnabled = currentConfig?.enabled || false;
  
  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('embed_title')}`)
    .setDescription(
      `**${await t('status')}** ${isEnabled ? await t('status_active') : await t('status_disabled')}\n\n` +
      `${isEnabled ? `**${await t('channel_incoming')}** <#${currentConfig.incomingChannel}>\n**${await t('channel_outgoing')}** <#${currentConfig.outgoingChannel}>\n` : ''}` +
      `\n> ${await t('menu_expires', { timestamp: `<t:${deleteTimestamp}:R>` })}`
    )
    .setColor(isEnabled ? 'GREEN' : 'RED')
    .setTimestamp();
  
  if (isEnabled && currentConfig) {
    if (Object.keys(currentConfig.otorol || {}).length > 0) {
      const otorolText = (await Promise.all(
        Object.entries(currentConfig.otorol).map(async ([type, roles]) =>
          `**${type === 'kullanıcı' ? await t('type_user') : type === 'bot' ? await t('type_bot') : type}:** ${roles.map(r => `<@&${r}>`).join(', ')}`
        )
      )).join('\n');
      embed.addField(await t('field_autorole'), otorolText.length > 1000 ? otorolText.slice(0, 1000) + '…' : otorolText, false);
    }
    if (Object.keys(currentConfig.otoisim || {}).length > 0) {
      const otoisimText = (await Promise.all(
        Object.entries(currentConfig.otoisim).map(async ([type, name]) =>
          `**${type === 'kullanıcı' ? await t('type_user') : type === 'bot' ? await t('type_bot') : type}:** ${name}`
        )
      )).join('\n');
      embed.addField(await t('field_autoname'), otoisimText, false);
    }
  }
  
  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('ggs_setup')
      .setLabel(await t('btn_setup'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('ggs_disable')
      .setLabel(await t('btn_disable'))
      .setStyle('DANGER')
      .setDisabled(!isEnabled)
  );
  
  const menuMsg = await message.channel.send({ embeds: [embed], components: [row] });
  
  const collector = menuMsg.createMessageComponentCollector({
    filter: i => i.user.id === userId,
    time: 5 * 60 * 1000
  });
  
  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'ggs_disable') {
      await interaction.deferUpdate();
      try {
        await client.db.delete(`welcomegoodbye_${guildId}`);
        await interaction.followUp({
          content: `${emojis.bot.succes} | ${await t('success_disabled')}`,
          ephemeral: true
        });
        await showMainMenu(client, message);
        menuMsg.delete().catch(() => {});
      } catch (err) {
        await interaction.followUp({
          content: `${emojis.bot.error} | ${await t('error_occurred', { error: err.message })}`,
          ephemeral: true
        });
      }
    } else if (interaction.customId === 'ggs_setup') {
      await interaction.deferUpdate();
      await startSetupFlow(client, message, interaction, menuMsg);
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

async function startSetupFlow(client, message, interaction, oldMenuMsg) {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'welcomegoodbye', key, placeholders);

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('setup_instructions')}`,
    ephemeral: true
  });
  
  const filter = m => m.author.id === message.author.id;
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
  
  const setupMsg = collected.first();
  const fullArgs = setupMsg.content;
  const parts = fullArgs
    .split(";")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length < 4) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_missing_params')}`
    );
    setTimeout(() => {
      setupMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  const incomingChannelParam = parts[0];
  const outgoingChannelParam = parts[1];
  const entryMessage = parts[2];
  const exitMessage = parts[3];

  function resolveChannel(param) {
    let channel = null;
    const idMatch = param.match(/^<#(\d+)>$/);
    if (idMatch) channel = message.guild.channels.cache.get(idMatch[1]);
    if (!channel) channel = message.guild.channels.cache.get(param);
    if (!channel)
      channel = message.guild.channels.cache.find(
        (ch) => ch.name === param.replace("#", "")
      );
    return channel;
  }

  const incomingChannel = resolveChannel(incomingChannelParam);
  if (!incomingChannel) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_incoming_not_found')}`
    );
    setTimeout(() => {
      setupMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  const outgoingChannel = resolveChannel(outgoingChannelParam);
  if (!outgoingChannel) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_outgoing_not_found')}`
    );
    setTimeout(() => {
      setupMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  let otorolConfig = {};
  let otoisimConfig = {};

  const normalizeType = (raw) => {
    const v = String(raw || '').toLowerCase();
    if (v === 'bot') return 'bot';
    return 'kullanıcı';
  };

  const findRole = (str) => {
    const clean = String(str || '').trim().replace(/^@+/, '');
    if (!clean) return null;
    const idMatch = clean.match(/^(?:<@&)?(\d{17,20})>?$/);
    if (idMatch) {
      const byId = message.guild.roles.cache.get(idMatch[1]);
      if (byId) return byId;
    }
    return (
      message.guild.roles.cache.get(clean) ||
      message.guild.roles.cache.find(
        (r) => r.name.toLowerCase() === clean.toLowerCase()
      )
    );
  };

  const addRole = (type, role) => {
    if (!role) return;
    if (!otorolConfig[type]) otorolConfig[type] = [];
    if (!otorolConfig[type].includes(role.id)) otorolConfig[type].push(role.id);
  };

  for (let i = 4; i < parts.length; i++) {
    const part = parts[i];
    const lowerPart = part.toLowerCase();
    if (lowerPart.startsWith('otorol') || lowerPart.startsWith('autorole')) {
      const tokens = part.split(' ').filter((t) => t.trim() !== '');
      if (tokens.length < 3) continue;
      const type = normalizeType(tokens[1]);
      const rest = part.slice(part.indexOf(tokens[1]) + tokens[1].length).trim();

      const mentionIds = [...rest.matchAll(/<@&(\d+)>/g)].map((m) => m[1]);
      mentionIds.forEach((id) => addRole(type, message.guild.roles.cache.get(id)));

      const remainder = rest.replace(/<@&\d+>/g, '');
      const segments = remainder.split(',').map((s) => s.trim()).filter(Boolean);
      for (const seg of segments.length ? segments : [remainder.trim()]) {
        if (!seg) continue;
        let role = findRole(seg);
        if (!role && seg.includes(' ')) {
          for (const tok of seg.split(/\s+/)) {
            role = findRole(tok);
            if (role) { addRole(type, role); role = null; }
          }
          continue;
        }
        addRole(type, role);
      }
    } else if (
      lowerPart.startsWith('otoisim') ||
      lowerPart.startsWith('autoname') ||
      lowerPart.startsWith('autoisim')
    ) {
      const tokens = part.split(' ').filter((t) => t.trim() !== '');
      if (tokens.length < 3) continue;
      const type = normalizeType(tokens[1]);
      const name = tokens.slice(2).join(' ');
      otoisimConfig[type] = name;
    }
  }

  let inviteTracking = false;
  if (entryMessage.includes("$davet") || exitMessage.includes("$davet")) {
    inviteTracking = true;
  }

  const configData = {
    incomingChannel: incomingChannel.id,
    outgoingChannel: outgoingChannel.id,
    entryMessage: entryMessage,
    exitMessage: exitMessage,
    otorol: otorolConfig,
    otoisim: otoisimConfig,
    inviteTracking: inviteTracking,
    enabled: true,
  };

  try {
    await client.db.set(`welcomegoodbye_${message.guild.id}`, configData);
    const successMsg = await message.channel.send(
      `${emojis.bot.succes} | ${await t('success_setup')}`
    );
    setTimeout(() => {
      setupMsg.delete().catch(() => {});
      successMsg.delete().catch(() => {});
    }, 8000);
    
    oldMenuMsg.delete().catch(() => {});
    await showMainMenu(client, message);
  } catch (err) {
    console.error(err);
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_save')}`
    );
    setTimeout(() => {
      setupMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
  }
};

exports.help = {
  name: 'welcomegoodbye',
  usage: 'welcomegoodbye',
  description: 'Configure welcome and goodbye system settings.',
  category: 'System',
  cooldown: 3,
  permissions: ['MANAGE_GUILD'],
};


