const { MessageActionRow, MessageButton, MessageEmbed, Permissions } = require('discord.js');
const { QuickDB } = require('quick.db');
const db = new QuickDB();
const { getEventLang } = require('../eventLang');

module.exports = async (client, interaction, member) => {
  const { customId, user, channel, guild } = interaction;
  const userId = user.id;

  if (customId === 'ticket_open') {
    const base = `ticket-${user.username.toLowerCase()}`.replace(/[^a-z0-9\-]/g, '');
    const existing = guild.channels.cache.find(
      (ch) => (ch.name === base || ch.name.startsWith(`${base}-`)) && !ch.name.includes('arsiv')
    );
    if (existing) {
      const existText = await getEventLang(userId, 'ticket_exists', { existing: String(existing) });
      return interaction.reply({ content: existText, ephemeral: true });
    }

    let channelName = base;
    let idx = 1;
    while (guild.channels.cache.some((ch) => ch.name === channelName)) {
      idx++;
      channelName = `${base}-${idx}`;
    }

    await interaction.deferReply({ ephemeral: true });

    const ticketChannel = await guild.channels.create(channelName, {
      type: 'GUILD_TEXT',
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [Permissions.FLAGS.VIEW_CHANNEL] },
        { id: user.id, allow: [Permissions.FLAGS.VIEW_CHANNEL, Permissions.FLAGS.SEND_MESSAGES] },
      ],
    });

    await db.set(`ticket_channel_${ticketChannel.id}`, user.id);

    const closeBtnLabel = await getEventLang(userId, 'ticket_btn_close');
    const addUserBtnLabel = await getEventLang(userId, 'ticket_btn_adduser');

    const buttons = new MessageActionRow().addComponents(
      new MessageButton().setCustomId('ticket_close').setLabel(closeBtnLabel).setStyle('DANGER'),
      new MessageButton().setCustomId('ticket_adduser').setLabel(addUserBtnLabel).setStyle('PRIMARY')
    );

    const titleText = await getEventLang(userId, 'ticket_created_title');
    const descText = await getEventLang(userId, 'ticket_created_desc', { user: String(user) });

    const embed = new MessageEmbed()
      .setTitle(titleText)
      .setDescription(descText)
      .setColor('#5865F2')
      .setFooter({ text: `Ticket ID: ${ticketChannel.id}` })
      .setTimestamp();

    await ticketChannel.send({ content: `${user}`, embeds: [embed], components: [buttons] });

    const createdMsg = await getEventLang(userId, 'ticket_created_msg', { channel: String(ticketChannel) });
    return interaction.editReply({ content: createdMsg });
  }

  const ticketOwnerId = await db.get(`ticket_channel_${channel.id}`);
  if (ticketOwnerId) {
    const isOwner = user.id === ticketOwnerId;
    const isStaff = member.permissions.has(Permissions.FLAGS.MANAGE_CHANNELS);

    if (customId === 'ticket_close') {
      if (!isOwner && !isStaff) {
        const noPermText = await getEventLang(userId, 'ticket_no_permission_close');
        return interaction.reply({ content: noPermText, ephemeral: true });
      }
      if (isOwner && !isStaff) {
        await channel.permissionOverwrites.edit(ticketOwnerId, { VIEW_CHANNEL: false });
        const userClosedText = await getEventLang(userId, 'ticket_user_closed');
        return interaction.reply({ content: userClosedText, ephemeral: true });
      }
      if (isStaff) {
        await interaction.deferReply({ ephemeral: true });

        let archiveCat = guild.channels.cache.find((c) => c.name === 'ticket-arsiv' && c.type === 'GUILD_CATEGORY');
        if (!archiveCat) {
          archiveCat = await guild.channels.create('ticket-arsiv', {
            type: 'GUILD_CATEGORY',
            permissionOverwrites: [
              { id: guild.roles.everyone.id, deny: [Permissions.FLAGS.VIEW_CHANNEL] },
            ],
          });
        } else {
          await archiveCat.permissionOverwrites.edit(guild.roles.everyone.id, { VIEW_CHANNEL: false }).catch(() => {});
        }

        let msgs;
        try {
          msgs = await channel.messages.fetch({ limit: 100 });
        } catch (err) {
          console.error('[Ticket] Could not fetch messages:', err);
          msgs = null;
        }
        let content = msgs
          ? msgs.map((m) => `[${new Date(m.createdTimestamp).toLocaleString()}] ${m.author.tag}: ${m.content}`).reverse().join('\n')
          : '';
        if (content.length > 1900) {
          content = content.slice(0, 1899) + '…';
        }

        let arcName = `${channel.name}-arsiv`;
        let idx2 = 1;
        while (guild.channels.cache.find((c) => c.name === arcName)) {
          idx2++;
          arcName = `${channel.name}-arsiv-${idx2}`;
        }

        const arcChannel = await guild.channels.create(arcName, {
          type: 'GUILD_TEXT',
          parent: archiveCat.id,
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: [Permissions.FLAGS.VIEW_CHANNEL] },
          ],
        });

        await arcChannel.send('```' + content + '```');

        await db.delete(`ticket_user_${ticketOwnerId}`);
        await db.delete(`ticket_channel_${channel.id}`);
        await channel.delete().catch(() => {});

        const archivedText = await getEventLang(userId, 'ticket_archived');
        return interaction.editReply({ content: archivedText }).catch(() => {});
      }
    }

    if (customId === 'ticket_adduser') {
      if (!isStaff) {
        const noPermAddText = await getEventLang(userId, 'ticket_no_permission_add');
        return interaction.reply({ content: noPermAddText, ephemeral: true });
      }
      const addPromptText = await getEventLang(userId, 'ticket_add_prompt');
      await interaction.reply({ content: addPromptText, ephemeral: true });

      const filter = (m) => m.author.id === user.id;
      const collector = channel.createMessageCollector({ filter, max: 1, time: 60000 });

      collector.on('collect', async (msg) => {
        const input = msg.content.trim();
        if (!/^\d{17,19}$/.test(input)) {
          const invalidIdText = await getEventLang(userId, 'ticket_invalid_id');
          await channel.send({ content: invalidIdText });
          msg.delete().catch(() => {});
          return;
        }
        collector.stop('ok');
        msg.delete().catch(() => {});

        let target;
        try { target = await guild.members.fetch(input); } catch { target = null; }
        if (!target) {
          const userNotExistText = await getEventLang(userId, 'ticket_user_not_exist');
          return channel.send({ content: userNotExistText });
        }

        await channel.permissionOverwrites.edit(target.id, { VIEW_CHANNEL: true, SEND_MESSAGES: true });
        const userAddedText = await getEventLang(userId, 'ticket_user_added', { userTag: target.user.tag });
        channel.send({ content: userAddedText });
        collector.stop('ok');
      });

      collector.on('end', async (collected, reason) => {
        if (reason !== 'ok') {
          const timeOutText = await getEventLang(userId, 'ticket_time_out');
          interaction.followUp({ content: timeOutText, ephemeral: true });
        }
      });
    }
  }
};
