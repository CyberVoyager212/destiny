const { MessageEmbed, Permissions, MessageActionRow, MessageButton } = require("discord.js");
const botConfig = require("../../../botConfig.js");
const { getEventLang } = require('../eventLang');

module.exports = async (client, guild) => {
  const toplamSunucu = client.guilds.cache.size;
  const toplamKullanici = client.users.cache.size;
  const botPrefix = botConfig.prefix;
  const supportServer = botConfig.supportServer;
  const langUserId = guild.ownerId || client.user.id;

  const embedTitle = await getEventLang(langUserId, 'guild_join_title');
  const embedDesc = await getEventLang(langUserId, 'guild_join_desc', {
    guildName: guild.name,
    owner: guild.ownerId,
    memberCount: guild.memberCount,
    region: guild.preferredLocale || 'Unknown',
    guildId: guild.id,
    totalGuilds: toplamSunucu,
    totalUsers: toplamKullanici,
    prefix: botPrefix,
    ownerId: client.config?.ownerId || 'unknown',
    supportServer,
  });
  const embedFooter = await getEventLang(langUserId, 'guild_join_footer');
  const channelTopic = await getEventLang(langUserId, 'guild_join_topic');
  const deleteBtnLabel = await getEventLang(langUserId, 'guild_join_delete_btn');

  const EmbedGiris = new MessageEmbed()
    .setColor("GREEN")
    .setTitle(`✅ ${embedTitle}`)
    .setDescription(embedDesc)
    .setThumbnail(
      guild.iconURL({ dynamic: true }) || client.user.displayAvatarURL()
    )
    .setFooter({
      text: embedFooter,
      iconURL: client.user.displayAvatarURL(),
    })
    .setTimestamp();

  try {
    let helpKanal = guild.channels.cache.find(
      (ch) => ch.name === "help" && ch.type === "GUILD_TEXT"
    );

    if (!helpKanal) {
      helpKanal = await guild.channels.create("help", {
        type: "GUILD_TEXT",
        topic: channelTopic,
        permissionOverwrites: [
          {
            id: guild.id,
            allow: [
              Permissions.FLAGS.VIEW_CHANNEL,
              Permissions.FLAGS.SEND_MESSAGES,
              Permissions.FLAGS.READ_MESSAGE_HISTORY,
            ],
          },
        ],
      });
    }

    if (helpKanal) {
      const deleteRow = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId('gh_delete_channel')
          .setLabel(deleteBtnLabel)
          .setStyle('DANGER')
      );
      await helpKanal.send({ embeds: [EmbedGiris], components: [deleteRow] });
    }
  } catch (hata) {
    console.error(
      "Help kanalı oluşturulamadı veya mesaj gönderilemedi:",
      hata
    );
  }

  try {
    const logKanal = await client.channels.fetch(botConfig.logChannelId);
    if (logKanal) {
      logKanal.send({ embeds: [EmbedGiris] });
    }
  } catch (hata) {
    console.error("Could not send message to log channel:", hata);
  }
};
