const { QuickDB } = require("quick.db");
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const db = new QuickDB();
const { MessageEmbed, MessageActionRow, MessageButton } = require("discord.js");
const emojis = require("../emoji.json");

// Aktif menüleri takip et
const activeMenus = new Map();

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  try {
    const userLang = await getUserLang(userId);
    const t = async (key, placeholders = {}) => await getLang(userId, 'wordfilter', key, placeholders);
    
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
    await showMainMenu(client, message, userLang);
  } catch (err) {
    console.error("wordfilter error:", err);
    const errText = await getLang(userId, 'wordfilter', 'error_generic');
    await errorReply(message, `${emojis.bot.error} | ${errText}`, 8000);
  }
};

async function showMainMenu(client, message, userLang) {
  const userId = message.author.id;
  const guildId = message.guild.id;
  const deleteTimestamp = Math.floor((Date.now() + 5 * 60 * 1000) / 1000);
  const t = async (key, placeholders = {}) => await getLang(userId, 'wordfilter', key, placeholders);
  
  const words = (await db.get(`engelKelime_${guildId}`)) || [];
  const wordCount = Array.isArray(words) ? words.length : 0;
  
  const embed = new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('menu_title')}`)
    .setDescription(await t('menu_description', { count: wordCount, timestamp: deleteTimestamp }))
    .setColor('ORANGE')
    .setTimestamp();
  
  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('engel_add')
      .setLabel(await t('button_add'))
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('engel_remove')
      .setLabel(await t('button_remove'))
      .setStyle('DANGER')
      .setDisabled(wordCount === 0),
    new MessageButton()
      .setCustomId('engel_list')
      .setLabel(await t('button_list'))
      .setStyle('PRIMARY')
      .setDisabled(wordCount === 0)
  );
  
  const menuMsg = await message.channel.send({ embeds: [embed], components: [row] });
  
  const collector = menuMsg.createMessageComponentCollector({
    filter: i => i.user.id === userId,
    time: 5 * 60 * 1000
  });
  
  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'engel_add') {
      await interaction.deferUpdate();
      await addWordFlow(client, message, interaction, menuMsg, userLang);
    } else if (interaction.customId === 'engel_remove') {
      await interaction.deferUpdate();
      await removeWordFlow(client, message, interaction, menuMsg, userLang);
    } else if (interaction.customId === 'engel_list') {
      await interaction.deferUpdate();
      await showWordList(client, message, interaction, userLang);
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

async function addWordFlow(client, message, interaction, oldMenuMsg, userLang) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'wordfilter', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('add_prompt')}`,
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
      content: `${emojis.bot.error} | ${await t('add_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const raw = inputMsg.content.trim();
  
  if (!raw) {
    await errorReply(message, `${emojis.bot.error} | ${await t('add_empty')}`, 8000);
    inputMsg.delete().catch(() => {});
    return;
  }
  
  const word = raw.toLowerCase();
  if (word.length > 200) {
    await errorReply(message, `${emojis.bot.error} | ${await t('add_too_long')}`, 8000);
    inputMsg.delete().catch(() => {});
    return;
  }
  
  let words = (await db.get(`engelKelime_${guildId}`)) || [];
  if (!Array.isArray(words)) words = [];
  
  if (words.includes(word)) {
    await errorReply(message, `${emojis.bot.error} | ${await t('add_already_exists', { word: raw })}`, 8000);
    inputMsg.delete().catch(() => {});
    return;
  }
  
  words.push(word);
  await db.set(`engelKelime_${guildId}`, words);
  
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('add_success', { word: raw, count: words.length })}`
  );
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
  
  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message, userLang);
}

async function removeWordFlow(client, message, interaction, oldMenuMsg, userLang) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'wordfilter', key, placeholders);
  
  await interaction.followUp({
    content: `${emojis.bot.succes} | ${await t('remove_prompt')}`,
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
      content: `${emojis.bot.error} | ${await t('remove_timeout')}`,
      ephemeral: true
    });
    return;
  }
  
  const inputMsg = collected.first();
  const raw = inputMsg.content.trim();
  const word = raw.toLowerCase();
  
  let words = (await db.get(`engelKelime_${guildId}`)) || [];
  if (!Array.isArray(words)) words = [];
  
  if (!words.includes(word)) {
    await errorReply(message, `${emojis.bot.error} | ${await t('remove_not_found', { word: raw })}`, 8000);
    inputMsg.delete().catch(() => {});
    return;
  }
  
  words = words.filter((w) => w !== word);
  await db.set(`engelKelime_${guildId}`, words);
  
  const successMsg = await message.channel.send(
    `${emojis.bot.succes} | ${await t('remove_success', { word: raw, count: words.length })}`
  );
  setTimeout(() => {
    inputMsg.delete().catch(() => {});
    successMsg.delete().catch(() => {});
  }, 8000);
  
  oldMenuMsg.delete().catch(() => {});
  await showMainMenu(client, message, userLang);
}

async function showWordList(client, message, interaction, userLang) {
  const guildId = message.guild.id;
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'wordfilter', key, placeholders);
  
  const words = (await db.get(`engelKelime_${guildId}`)) || [];
  
  if (!Array.isArray(words) || words.length === 0) {
    await interaction.followUp({
      content: `${emojis.bot.error} | ${await t('list_empty')}`,
      ephemeral: true
    });
    return;
  }
  
  const perPage = 25;
  const chunk = words.slice(0, perPage);
  let desc = chunk.map((w, idx) => `**${idx + 1}.** ${w}`).join("\n");
  if (desc.length > 4000) desc = desc.slice(0, 4000) + '…';
  
  const embed = new MessageEmbed()
    .setTitle(await t('list_title'))
    .setColor("ORANGE")
    .setDescription(desc)
    .setFooter({ text: await t('list_footer', { count: words.length }) })
    .setTimestamp();
  
  if (words.length > perPage) {
    embed.addField("Note", await t('list_note', { limit: perPage }));
  }
  
  await interaction.followUp({ embeds: [embed], ephemeral: true });
}

exports.help = {
  name: 'wordfilter',
  usage: 'wordfilter',
  description: 'Advanced word filtering system menu',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_MESSAGES'],
  extraFields: [
    {
      name: 'Features',
      value: '➕ Add Word | ➖ Remove Word | 📋 List',
      inline: false,
    },
  ],
};
