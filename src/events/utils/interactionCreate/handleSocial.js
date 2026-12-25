const { MessageActionRow, MessageButton, MessageEmbed } = require('discord.js');
const fs = require('fs');
const path = require('path');
const { getEventLang } = require('../eventLang');

const SOSYAL_DB_FILE = path.join(__dirname, '..', '..', '..', 'utils', 'data', 'sosyal', 'sosyal.json');

async function sosyalGet(key) {
  try {
    const data = JSON.parse(await fs.promises.readFile(SOSYAL_DB_FILE, 'utf8'));
    return data[key] !== undefined ? data[key] : null;
  } catch { return null; }
}

async function sosyalDel(key) {
  try {
    const data = JSON.parse(await fs.promises.readFile(SOSYAL_DB_FILE, 'utf8'));
    delete data[key];
    await fs.promises.writeFile(SOSYAL_DB_FILE, JSON.stringify(data, null, 2));
  } catch {}
}

async function sosyalSet(key, value) {
  let data = {};
  try {
    data = JSON.parse(await fs.promises.readFile(SOSYAL_DB_FILE, 'utf8'));
  } catch {}
  data[key] = value;
  try {
    await fs.promises.writeFile(SOSYAL_DB_FILE, JSON.stringify(data, null, 2));
  } catch {}
}

module.exports = async (client, interaction, member) => {
  const { customId, user, guild } = interaction;
  const userId = user.id;

  const hedefKullaniciId = customId.split('_').slice(2).join('_');
  if (user.id !== hedefKullaniciId) {
    const notYourBtnText = await getEventLang(userId, 'not_your_button');
    return interaction.reply({ content: notYourBtnText, ephemeral: true });
  }

  const sosyalKanalKey = `sosyal_kanal_${guild.id}_${hedefKullaniciId}`;
  const kanalBilgi = await sosyalGet(sosyalKanalKey);

  if (!kanalBilgi) {
    const infoNotFoundText = await getEventLang(userId, 'social_info_not_found');
    return interaction.reply({
      content: infoNotFoundText,
      ephemeral: true,
    });
  }

  if (customId.startsWith('social_sil_')) {
    await interaction.deferReply({ ephemeral: true });
    const silinecekKanal = guild.channels.cache.get(kanalBilgi.channelId);
    await sosyalDel(sosyalKanalKey);
    if (silinecekKanal) {
      await silinecekKanal.delete().catch(() => {});
    }
    const deletedText = await getEventLang(userId, 'social_deleted');
    return interaction.editReply({
      content: deletedText,
    }).catch(() => {});
  }

  if (customId.startsWith('social_ac_')) {
    await interaction.deferReply({ ephemeral: true });
    try {
      const eskiKanal = guild.channels.cache.get(kanalBilgi.channelId);
      if (eskiKanal) {
        await eskiKanal.delete().catch(() => {});
      }

      const channelBase = `desnet-${user.username.toLowerCase()}`.replace(/[^a-z0-9\-]/g, '');
      let channelName = channelBase;
      let chIdx = 1;
      while (guild.channels.cache.some((ch) => ch.name === channelName)) {
        channelName = `${channelBase}-${chIdx}`;
        chIdx++;
      }
      const topicText = await getEventLang(userId, 'social_topic', { displayName: member.displayName });
      const yeniKanal = await guild.channels.create(channelName, {
        type: 'GUILD_TEXT',
        topic: topicText,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: ['VIEW_CHANNEL'] },
          { id: user.id, allow: ['VIEW_CHANNEL', 'SEND_MESSAGES'] },
        ],
      });

      const openBtnLabel = await getEventLang(userId, 'social_btn_open');
      const deleteBtnLabel = await getEventLang(userId, 'social_btn_delete');
      const silBtnRow = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId(`social_ac_${hedefKullaniciId}`)
          .setLabel(openBtnLabel)
          .setStyle('PRIMARY'),
        new MessageButton()
          .setCustomId(`social_sil_${hedefKullaniciId}`)
          .setLabel(deleteBtnLabel)
          .setStyle('DANGER'),
      );
      const titleText = await getEventLang(userId, 'social_embed_title');
      const descText = await getEventLang(userId, 'social_embed_desc', { displayName: member.displayName });
      const footerText = await getEventLang(userId, 'social_footer');

      const silEmbed = new MessageEmbed()
        .setTitle(titleText)
        .setDescription(descText)
        .setColor('#5865F2')
        .setFooter({ text: footerText })
        .setTimestamp();
      
      const kontrolMesaji = await yeniKanal.send({
        embeds: [silEmbed],
        components: [silBtnRow],
      });

      await sosyalSet(sosyalKanalKey, {
        channelId: yeniKanal.id,
        kontrolMesajId: kontrolMesaji.id,
        guildId: guild.id,
        kullaniciId: hedefKullaniciId,
      });

      const socialCommand = client.commands.get('social');
      if (socialCommand && typeof socialCommand.runFromChannel === 'function') {
        await socialCommand.runFromChannel(client, yeniKanal, user);
        const openedText = await getEventLang(userId, 'social_opened', { channel: String(yeniKanal) });
        return interaction.editReply({ content: openedText }).catch(() => {});
      } else {
        const noCmdText = await getEventLang(userId, 'social_created_no_cmd', { channel: String(yeniKanal) });
        return interaction.editReply({
          content: noCmdText,
        }).catch(() => {});
      }
    } catch (err) {
      console.error('Social open error:', err);
      const errText = await getEventLang(userId, 'social_error', { error: err.message });
      return interaction.editReply({ content: errText }).catch(() => {});
    }
  }
};
