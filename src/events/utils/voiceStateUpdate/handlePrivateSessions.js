const { MessageActionRow, MessageButton, MessageEmbed } = require('discord.js');
const { getEventLang } = require('../eventLang');

module.exports = async (client, oldState, newState) => {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  const cfg = await client.db.get(`privateses_${guild.id}`);
  if (!cfg) return;

  const hubId = cfg.hubId;
  const listKey = `privateses_list_${guild.id}`;

  if (newState.channelId === hubId && oldState.channelId !== hubId) {
    const member = newState.member;
    if (!member) return;

    const existingList = (await client.db.get(listKey)) || [];
    const existingMeta = existingList.find((x) => x.ownerId === member.id);
    if (existingMeta) {
      try {
        const existingVoice = guild.channels.cache.get(existingMeta.voiceId);
        if (existingVoice && existingVoice.isVoice()) {
          await member.voice.setChannel(existingMeta.voiceId);
        }
      } catch (err) {
        console.warn('Failed to move to existing room:', err.message || err);
      }
      return;
    }

    let parent = null;
    if (cfg.categoryId)
      parent = guild.channels.cache.get(cfg.categoryId) || null;

    const voiceOverwrites = [
      { id: guild.roles.everyone.id, deny: ['VIEW_CHANNEL', 'CONNECT'] },
      {
        id: member.id,
        allow: ['VIEW_CHANNEL', 'CONNECT', 'SPEAK', 'MANAGE_CHANNELS'],
      },
      {
        id: client.user.id,
        allow: ['VIEW_CHANNEL', 'CONNECT', 'SPEAK', 'MANAGE_CHANNELS'],
      },
    ];

    const textOverwrites = [
      { id: guild.roles.everyone.id, deny: ['VIEW_CHANNEL'] },
      {
        id: member.id,
        allow: [
          'VIEW_CHANNEL',
          'SEND_MESSAGES',
          'EMBED_LINKS',
          'READ_MESSAGE_HISTORY',
        ],
      },
      {
        id: client.user.id,
        allow: ['VIEW_CHANNEL', 'SEND_MESSAGES', 'EMBED_LINKS'],
      },
    ];

    // Kullanıcının önceki oda ismini kontrol et
    const userNameKey = `privateses_username_${guild.id}_${member.id}`;
    const savedName = await client.db.get(userNameKey);
    
    const safeName = (savedName || `${member.user.username}`)
      .slice(0, 90)
      .replace(/[^a-zA-Z0-9-\u00C0-\u017F_ ]/g, '');
    let voiceChannel;
    try {
      voiceChannel = await guild.channels.create(
        safeName || `private-${member.id}`,
        {
          type: 'GUILD_VOICE',
          parent: parent ? parent.id : undefined,
          permissionOverwrites: voiceOverwrites,
          reason: `Private voice channel created for ${member.user.tag}.`,
        }
      );
    } catch (e) {
      console.error('Failed to create private voice channel:', e);
      return;
    }

    const list = (await client.db.get(listKey)) || [];
    list.push({
      voiceId: voiceChannel.id,
      ownerId: member.id,
      createdAt: Date.now(),
      locked: false,
    });
    await client.db.set(listKey, list);

    try {
      await member.voice.setChannel(voiceChannel.id);
    } catch (e) {
      console.warn('Failed to move user:', e.message);
    }

    // Ses kanalının mesaj gönderilmesini aktif et
    try {
      await voiceChannel.edit({
        rateLimitPerUser: 0, // Yavaş mod kapalı
      });
    } catch (e) {
      console.warn('Failed to set voice channel message rate limit:', e);
    }

    const authorText = await getEventLang(member.id, 'ps_panel_author');
    const titleText = await getEventLang(member.id, 'ps_panel_title');
    const roomLabel = await getEventLang(member.id, 'ps_panel_room');
    const ownerLabel = await getEventLang(member.id, 'ps_panel_owner');
    const statusLabel = await getEventLang(member.id, 'ps_panel_status');
    const lockedText = await getEventLang(member.id, 'ps_panel_status_locked');
    const unlockedText = await getEventLang(member.id, 'ps_panel_status_unlocked');
    const descBottom = await getEventLang(member.id, 'ps_panel_desc');

    const isLocked = list.find(x => x.voiceId === voiceChannel.id)?.locked;
    const statusStr = isLocked ? lockedText : unlockedText;

    const embed = new MessageEmbed()
      .setAuthor({
        name: authorText,
        iconURL: member.user.displayAvatarURL({ dynamic: true })
      })
      .setTitle(titleText)
      .setDescription(
        `**${roomLabel}:** ${voiceChannel.name}\n` +
        `**${ownerLabel}:** ${member}\n` +
        `**${statusLabel}:** ${statusStr}\n\n` +
        `${descBottom}`
      )
      .setColor('#5865F2')
      .setFooter({
        text: await getEventLang(member.id, 'ps_panel_room_num', { num: list.length }),
        iconURL: guild.iconURL({ dynamic: true })
      })
      .setTimestamp();

    const btnRenameLabel = await getEventLang(member.id, 'ps_btn_rename');
    const btnLockLabel = await getEventLang(member.id, 'ps_btn_lock');
    const btnInviteLabel = await getEventLang(member.id, 'ps_btn_invite');
    const btnKickLabel = await getEventLang(member.id, 'ps_btn_kick');
    const btnDeleteLabel = await getEventLang(member.id, 'ps_btn_delete');

    const row = new MessageActionRow().addComponents(
      new MessageButton()
        .setCustomId(`ps_rename_${voiceChannel.id}`)
        .setLabel(btnRenameLabel)
        .setEmoji('✏️')
        .setStyle('PRIMARY'),
      new MessageButton()
        .setCustomId(`ps_lock_${voiceChannel.id}`)
        .setLabel(btnLockLabel)
        .setEmoji('🔒')
        .setStyle('SECONDARY'),
      new MessageButton()
        .setCustomId(`ps_invite_${voiceChannel.id}`)
        .setLabel(btnInviteLabel)
        .setEmoji('➕')
        .setStyle('SUCCESS'),
      new MessageButton()
        .setCustomId(`ps_kick_${voiceChannel.id}`)
        .setLabel(btnKickLabel)
        .setEmoji('👢')
        .setStyle('DANGER'),
      new MessageButton()
        .setCustomId(`ps_delete_${voiceChannel.id}`)
        .setLabel(btnDeleteLabel)
        .setEmoji('🗑️')
        .setStyle('DANGER')
    );

    try {
      await voiceChannel.send({ embeds: [embed], components: [row] });
    } catch (e) {
      console.error('Failed to send control panel message:', e);
    }

    return;
  }

  if (oldState.channelId) {
    const metaList = (await client.db.get(listKey)) || [];
    const meta = metaList.find((x) => x.voiceId === oldState.channelId);
    if (meta) {
      const vch = guild.channels.cache.get(meta.voiceId);
      if (vch && vch.members.size === 0) {
        setTimeout(async () => {
          const vch2 = guild.channels.cache.get(meta.voiceId);
          if (!vch2) {
            const filtered = (await client.db.get(listKey)) || [];
            await client.db.set(
              listKey,
              filtered.filter((x) => x.voiceId !== meta.voiceId)
            );
            return;
          }
          if (vch2.members.size === 0) {
            try {
              await vch2.delete('Private channel deleted: empty.');
            } catch (e) {
              console.warn('Failed to delete voice channel:', e);
            }
            const filtered = (await client.db.get(listKey)) || [];
            await client.db.set(
              listKey,
              filtered.filter((x) => x.voiceId !== meta.voiceId)
            );
          }
        }, 5 * 1000);
      }
    }
  }
};
