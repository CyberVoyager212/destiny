const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

// Aktif menüleri takip et
const activeMenus = new Map();

exports.execute = async (client, message, args) => {
  const userId = message.author.id;

  // Zaten açık menü varsa eski menüyü temizle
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

  // Ana menüyü göster
  await showMainMenu(client, message);
};

async function showMainMenu(client, message) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'kayitsistemi', key, placeholders);
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
  const db = client.db;

  // Mevcut sistemi kontrol et
  const kayitsizRolID = await db.get(`kayitsizRol_${guildId}`);
  const kayitsizKanalID = await db.get(`kayitsizKanal_${guildId}`);
  const maleRolID = await db.get(`maleRol_${guildId}`);
  const femaleRolID = await db.get(`femaleRol_${guildId}`);
  const otoIsim = await db.get(`autoName_${guildId}`);

  const isInstalled = !!(kayitsizRolID || kayitsizKanalID);
  const mode = (maleRolID && femaleRolID) ? 'gender' : 'normal';

  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('menu_title')}`)
    .setDescription(
      `${await t('status_label')} ${isInstalled ? await t('status_installed') : await t('status_not_installed')}\n` +
      `${await t('mode_label')} ${isInstalled ? (mode === 'gender' ? await t('mode_gender') : await t('mode_normal')) : await t('mode_none')}\n` +
      `${await t('autoname_label')} ${otoIsim || await t('autoname_unset')}\n\n` +
      await t('menu_delete_note', { timestamp: deleteTimestamp })
    )
    .setColor(isInstalled ? 'GREEN' : 'RED')
    .setTimestamp();

  if (isInstalled) {
    if (kayitsizRolID) embed.addField(await t('field_unreg_role'), `<@&${kayitsizRolID}>`, true);
    if (kayitsizKanalID) embed.addField(await t('field_channel'), `<#${kayitsizKanalID}>`, true);
    if (maleRolID) embed.addField(await t('field_male_role'), `<@&${maleRolID}>`, true);
    if (femaleRolID) embed.addField(await t('field_female_role'), `<@&${femaleRolID}>`, true);
  }

  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('ks_setup')
      .setLabel(await t('btn_setup'))
      .setStyle('PRIMARY')
      .setDisabled(isInstalled),
    new MessageButton()
      .setCustomId('ks_autoname')
      .setLabel(await t('btn_autoname'))
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('ks_delete')
      .setLabel(await t('btn_delete'))
      .setStyle('DANGER')
      .setDisabled(!isInstalled)
  );

  const menuMsg = await message.channel.send({ embeds: [embed], components: [row] });

  const collector = menuMsg.createMessageComponentCollector({
    filter: i => i.user.id === userId,
    time: 5 * 60 * 1000
  });

  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'ks_setup') {
      await interaction.deferUpdate();
      await setupFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'ks_autoname') {
      await interaction.deferUpdate();
      await autonameFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'ks_delete') {
      await interaction.deferUpdate();
      await deleteFlow(client, message, interaction, menuMsg);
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

async function setupFlow(client, message, interaction, oldMenuMsg) {
  const guildId = message.guild.id;
  const db = client.db;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'kayitsistemi', key, placeholders);

  await interaction.followUp({
    content: await t('setup_prompt'),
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

  const inputMsg = collected.first();
  let mode = inputMsg.content.trim().toLowerCase();
  if (mode === 'cinsiyet' || mode === 'gender') mode = 'gender';
  else if (mode === 'normal') mode = 'normal';
  else mode = null;

  if (!mode) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_invalid_mode')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  const startTime = Date.now();
  const progressMsg = await message.channel.send(await t('setup_progress'));

  try {
    const unregName = await t('role_unregistered');
    const staffName = await t('role_staff');
    const channelName = await t('channel_unregistered');
    const maleName = await t('role_male');
    const femaleName = await t('role_female');

    // Roller oluştur
    let kayitsizRol = message.guild.roles.cache.find((r) => r.name === unregName) ||
      await message.guild.roles.create({
        name: unregName,
        color: '#808080',
        permissions: [],
      });

    let yetkiliRol = message.guild.roles.cache.find((r) => r.name === staffName) ||
      await message.guild.roles.create({
        name: staffName,
        color: '#0000FF',
        permissions: ['MANAGE_ROLES', 'MANAGE_CHANNELS'],
      });

    let kayitsizKanal = message.guild.channels.cache.find((c) => c.name === channelName) ||
      await message.guild.channels.create(channelName, {
        type: 'GUILD_TEXT',
        permissionOverwrites: [
          { id: message.guild.id, deny: ['VIEW_CHANNEL'] },
          { id: kayitsizRol.id, allow: ['VIEW_CHANNEL'] },
          { id: yetkiliRol.id, allow: ['VIEW_CHANNEL'] },
        ],
      });

    // Kayıtsız rolü tüm kanallardan engelle
    for (const ch of message.guild.channels.cache.values()) {
      if (ch.id !== kayitsizKanal.id) {
        await ch.permissionOverwrites.edit(kayitsizRol, { VIEW_CHANNEL: false }).catch(() => {});
      }
    }

    let maleRol = null;
    let femaleRol = null;
    if (mode === 'gender') {
      maleRol = message.guild.roles.cache.find((r) => r.name === maleName) ||
        await message.guild.roles.create({
          name: maleName,
          color: '#3498db',
          permissions: [],
        });

      femaleRol = message.guild.roles.cache.find((r) => r.name === femaleName) ||
        await message.guild.roles.create({
          name: femaleName,
          color: '#e91e63',
          permissions: [],
        });
    }

    // Veritabanına kaydet
    await db.set(`kayitsizRol_${guildId}`, kayitsizRol.id);
    await db.set(`kayitsizKanal_${guildId}`, kayitsizKanal.id);
    await db.set(`yetkiliRol_${guildId}`, yetkiliRol.id);

    if (mode === 'gender') {
      await db.set(`maleRol_${guildId}`, maleRol.id);
      await db.set(`femaleRol_${guildId}`, femaleRol.id);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    const genderLines = mode === 'gender'
      ? (await t('line_male', { name: maleRol.name })) + '\n' + (await t('line_female', { name: femaleRol.name })) + '\n'
      : '';

    await progressMsg.edit(
      `${emojis.bot.succes} | ${await t('setup_success_title', { mode: mode.toUpperCase() })}\n` +
      await t('setup_success_body', {
        unregRole: kayitsizRol.name,
        staffRole: yetkiliRol.name,
        channel: kayitsizKanal.name,
        genderLines,
        duration,
      })
    );

    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      progressMsg.delete().catch(() => {});
    }, 8000);
  } catch (err) {
    console.error(err);
    await progressMsg.edit(`${emojis.bot.error} | ${await t('error_generic', { error: err.message })}`);
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      progressMsg.delete().catch(() => {});
    }, 8000);
  }

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function autonameFlow(client, message, interaction, oldMenuMsg) {
  const guildId = message.guild.id;
  const db = client.db;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'kayitsistemi', key, placeholders);

  await interaction.followUp({
    content: await t('autoname_prompt'),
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

  const inputMsg = collected.first();
  const defaultName = inputMsg.content.trim();

  if (!defaultName) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_invalid_name')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  await db.set(`autoName_${guildId}`, defaultName);
  const successMsg = await message.channel.send(
    await t('autoname_success', { name: defaultName })
  );

  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function deleteFlow(client, message, interaction, oldMenuMsg) {
  const guildId = message.guild.id;
  const db = client.db;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'kayitsistemi', key, placeholders);

  const kayitsizRolID = await db.get(`kayitsizRol_${guildId}`);
  const kayitsizKanalID = await db.get(`kayitsizKanal_${guildId}`);
  const yetkiliRolID = await db.get(`yetkiliRol_${guildId}`);
  const maleRolID = await db.get(`maleRol_${guildId}`);
  const femaleRolID = await db.get(`femaleRol_${guildId}`);
  const otoIsim = await db.get(`autoName_${guildId}`);

  // Rolleri ve kanalı sil
  if (kayitsizRolID) {
    const r = message.guild.roles.cache.get(kayitsizRolID);
    if (r) await r.delete().catch(() => {});
    await db.delete(`kayitsizRol_${guildId}`);
  }

  if (kayitsizKanalID) {
    const c = message.guild.channels.cache.get(kayitsizKanalID);
    if (c) await c.delete().catch(() => {});
    await db.delete(`kayitsizKanal_${guildId}`);
  }

  if (yetkiliRolID) {
    const r = message.guild.roles.cache.get(yetkiliRolID);
    if (r) await r.delete().catch(() => {});
    await db.delete(`yetkiliRol_${guildId}`);
  }

  if (maleRolID) {
    const r = message.guild.roles.cache.get(maleRolID);
    if (r) await r.delete().catch(() => {});
    await db.delete(`maleRol_${guildId}`);
  }

  if (femaleRolID) {
    const r = message.guild.roles.cache.get(femaleRolID);
    if (r) await r.delete().catch(() => {});
    await db.delete(`femaleRol_${guildId}`);
  }

  if (otoIsim) {
    await db.delete(`autoName_${guildId}`);
  }

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('delete_success')}`,
    ephemeral: true
  });

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

exports.help = {
  name: 'registersystem',
  aliases: ['kayitsistemi', 'register'],
  usage: 'registersystem',
  description: 'Opens server registration system setup menu.',
  category: 'System',
  cooldown: 3,
  permissions: ['MANAGE_GUILD'],
};
