const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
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
  const t = async (key, placeholders = {}) => await getLang(userId, 'tagban', key, placeholders);
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);

  // Yasaklı etiketleri say
  const allKeys = await client.db.all();
  const bannedCount = allKeys.filter(item =>
    item.id.startsWith(`etiketYasak_${guildId}_`) && item.value === true
  ).length;

  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('embed_title')}`)
    .setDescription(
      await t('embed_description', { count: bannedCount, timestamp: deleteTimestamp })
    )
    .setColor('PURPLE')
    .setTimestamp();

  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('etiket_ban')
      .setLabel(await t('button_ban'))
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('etiket_unban')
      .setLabel(await t('button_unban'))
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('etiket_list')
      .setLabel(await t('button_list'))
      .setStyle('PRIMARY')
      .setDisabled(bannedCount === 0)
  );

  const menuMsg = await message.channel.send({ embeds: [embed], components: [row] });

  const collector = menuMsg.createMessageComponentCollector({
    filter: i => i.user.id === userId,
    time: 5 * 60 * 1000
  });

  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'etiket_ban') {
      await interaction.deferUpdate();
      await banTagFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'etiket_unban') {
      await interaction.deferUpdate();
      await unbanTagFlow(client, message, interaction, menuMsg);
    } else if (interaction.customId === 'etiket_list') {
      await interaction.deferUpdate();
      await showBannedList(client, message, interaction);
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

async function banTagFlow(client, message, interaction, oldMenuMsg) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'tagban', key, placeholders);

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('prompt_ban')}`,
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
  let target = inputMsg.mentions.members.first() ||
               inputMsg.mentions.roles.first() ||
               message.guild.members.cache.get(inputMsg.content.trim()) ||
               message.guild.roles.cache.get(inputMsg.content.trim());

  if (!target) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_not_found')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  const targetId = target.id;
  const targetName = target.user ? target.user.tag : target.name;
  const targetType = await t(target.user ? 'type_user' : 'type_role');

  await client.db.set(`etiketYasak_${guildId}_${targetId}`, true);

  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('success_banned', { name: targetName, type: targetType })}`
  );
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function unbanTagFlow(client, message, interaction, oldMenuMsg) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'tagban', key, placeholders);

  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('prompt_unban')}`,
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
  let target = inputMsg.mentions.members.first() ||
               inputMsg.mentions.roles.first() ||
               message.guild.members.cache.get(inputMsg.content.trim()) ||
               message.guild.roles.cache.get(inputMsg.content.trim());

  if (!target) {
    const errMsg = await message.channel.send(
      `${emojis.bot.error} | ${await t('error_not_found')}`
    );
    setTimeout(() => {
      inputMsg.delete().catch(() => {});
      errMsg.delete().catch(() => {});
    }, 8000);
    return;
  }

  const targetId = target.id;
  const targetName = target.user ? target.user.tag : target.name;
  const targetType = await t(target.user ? 'type_user' : 'type_role');

  await client.db.delete(`etiketYasak_${guildId}_${targetId}`);

  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('success_unbanned', { name: targetName, type: targetType })}`
  );
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);

  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message);
}

async function showBannedList(client, message, interaction) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'tagban', key, placeholders);

  const allKeys = await client.db.all();
  const bannedItems = allKeys.filter(item =>
    item.id.startsWith(`etiketYasak_${guildId}_`) && item.value === true
  );

  if (bannedItems.length === 0) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('list_empty')}`,
      ephemeral: true
    });
    return;
  }

  let desc = '';
  bannedItems.slice(0, 25).forEach((item, idx) => {
    const targetId = item.id.split('_').pop();
    const member = message.guild.members.cache.get(targetId);
    const role = message.guild.roles.cache.get(targetId);

    if (member) {
      desc += `**${idx + 1}.** 👤 ${member.user.tag} (${targetId})\n`;
    } else if (role) {
      desc += `**${idx + 1}.** 🎭 ${role.name} (${targetId})\n`;
    } else {
      desc += `**${idx + 1}.** ❓ ID: ${targetId}\n`;
    }
  });

  if (desc.length > 4000) desc = desc.slice(0, 4000) + '…';

  const embed = new MessageEmbed()
    .setTitle(await t('list_title'))
    .setColor('RED')
    .setDescription(desc || await t('list_empty'))
    .setFooter({ text: await t('list_total', { count: bannedItems.length }) })
    .setTimestamp();

  if (bannedItems.length > 25) {
    embed.addField('Not', await t('list_note'));
  }

  await interaction.followUp({ embeds: [embed], ephemeral: true });
}

exports.help = {
  name: 'tagban',
  usage: 'tagban',
  description: 'Manages tag banning for users/roles from menu',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_MESSAGES'],
};
