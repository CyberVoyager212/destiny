const { Permissions } = require('discord.js');
const { getEventLang } = require('../eventLang');

module.exports = async (client, interaction, db) => {
  const { customId, user, guild } = interaction;
  const userId = user.id;
  
  const listKey = `privateses_list_${guild.id}`;
  const list = (await db.get(listKey)) || [];
  const [prefix, action, voiceId] = customId.split('_');
  const meta = list.find((x) => x.voiceId === voiceId);
  
  if (!meta) {
    const text = await getEventLang(userId, 'ps_room_not_exists');
    return interaction.reply({ 
      content: text, 
      ephemeral: true 
    });
  }
  
  const voiceChannel = guild.channels.cache.get(meta.voiceId);
  if (!voiceChannel) {
    const text = await getEventLang(userId, 'ps_channel_not_found');
    return interaction.reply({ 
      content: text, 
      ephemeral: true 
    });
  }
  
  if (user.id !== meta.ownerId) {
    const text = await getEventLang(userId, 'ps_not_owner');
    return interaction.reply({ 
      content: text, 
      ephemeral: true 
    });
  }

  // İsim değiştir
  if (action === 'rename') {
    const text = await getEventLang(userId, 'ps_rename_prompt');
    await interaction.reply({ 
      content: text,
      ephemeral: true 
    });
    
    const filter = (m) => m.author.id === user.id;
    const collector = voiceChannel.createMessageCollector({ 
      filter, 
      max: 1, 
      time: 60000 
    });
    
    collector.on('collect', async (msg) => {
      const newName = msg.content.trim().slice(0, 90);
      
      try {
        await voiceChannel.setName(newName);
        
        const userNameKey = `privateses_username_${guild.id}_${user.id}`;
        await client.db.set(userNameKey, newName);
        
        const successText = await getEventLang(userId, 'ps_rename_success', { newName });
        await interaction.followUp({ 
          content: successText,
          ephemeral: true 
        });
        
        setTimeout(() => {
          msg.delete().catch(() => {});
        }, 3000);
      } catch (err) {
        const failText = await getEventLang(userId, 'ps_rename_failed', { error: err.message });
        await interaction.followUp({
          content: failText,
          ephemeral: true
        });
      }
      collector.stop('ok');
    });
    
    collector.on('end', async (collected) => {
      if (collected.size === 0) {
        const timeoutText = await getEventLang(userId, 'ps_timeout');
        interaction.followUp({
          content: timeoutText,
          ephemeral: true
        }).catch(() => {});
      }
    });
  }

  // Kilitle/Aç
  if (action === 'lock') {
    const me = guild.members.me || (await guild.members.fetchMe().catch(() => null));
    if (!me || !me.permissions.has(Permissions.FLAGS.MANAGE_CHANNELS)) {
      const permErrText = await getEventLang(userId, 'interaction_error', { error: 'Missing MANAGE_CHANNELS permission' });
      return interaction.reply({
        content: permErrText,
        ephemeral: true
      });
    }

    meta.locked = !meta.locked;
    const updated = list.map((x) => (x.voiceId === meta.voiceId ? meta : x));
    await client.db.set(listKey, updated);

    try {
      if (meta.locked) {
        await voiceChannel.permissionOverwrites.edit(guild.roles.everyone.id, { 
          VIEW_CHANNEL: false, 
          CONNECT: false 
        });
        const lockText = await getEventLang(userId, 'ps_locked');
        await interaction.reply({ 
          content: lockText,
          ephemeral: true 
        });
      } else {
        await voiceChannel.permissionOverwrites.edit(guild.roles.everyone.id, { 
          VIEW_CHANNEL: true, 
          CONNECT: true 
        });
        const unlockText = await getEventLang(userId, 'ps_unlocked');
        await interaction.reply({ 
          content: unlockText,
          ephemeral: true 
        });
      }
    } catch (err) {
      const lockFailText = await getEventLang(userId, 'ps_lock_failed', { error: err.message });
      await interaction.reply({
        content: lockFailText,
        ephemeral: true
      });
    }
  }

  // Davet et
  if (action === 'invite') {
    const invitePrompt = await getEventLang(userId, 'ps_invite_prompt');
    await interaction.reply({ 
      content: invitePrompt,
      ephemeral: true 
    });
    
    const filter = (m) => m.author.id === user.id;
    const collector = voiceChannel.createMessageCollector({ 
      filter, 
      max: 1, 
      time: 60000 
    });
    
    collector.on('collect', async (msg) => {
      const input = msg.content.trim();
      let target = msg.mentions.members.first();
      
      if (!target && /^\d{17,19}$/.test(input)) {
        try {
          target = await guild.members.fetch(input);
        } catch (err) {
          target = null;
        }
      }
      
      if (!target) {
        const notFoundText = await getEventLang(userId, 'user_not_found');
        await voiceChannel.send(notFoundText);
        setTimeout(() => msg.delete().catch(() => {}), 3000);
        return;
      }
      
      try {
        await voiceChannel.permissionOverwrites.edit(target.id, { 
          CONNECT: true, 
          VIEW_CHANNEL: true 
        });
        
        const inviteSuccessText = await getEventLang(userId, 'ps_invite_success', { target: String(target) });
        await voiceChannel.send(inviteSuccessText);
        setTimeout(() => msg.delete().catch(() => {}), 3000);
      } catch (err) {
        const inviteFailText = await getEventLang(userId, 'ps_invite_failed', { error: err.message });
        await voiceChannel.send(inviteFailText);
      }
      collector.stop('ok');
    });
    
    collector.on('end', async (collected) => {
      if (collected.size === 0) {
        const timeoutText = await getEventLang(userId, 'ps_timeout');
        interaction.followUp({
          content: timeoutText,
          ephemeral: true
        }).catch(() => {});
      }
    });
  }

  // Kullanıcı at
  if (action === 'kick') {
    const kickPrompt = await getEventLang(userId, 'ps_kick_prompt');
    await interaction.reply({ 
      content: kickPrompt,
      ephemeral: true 
    });
    
    const filter = (m) => m.author.id === user.id;
    const collector = voiceChannel.createMessageCollector({ 
      filter, 
      max: 1, 
      time: 60000 
    });
    
    collector.on('collect', async (msg) => {
      const input = msg.content.trim();
      let target = msg.mentions.members.first();
      
      if (!target && /^\d{17,19}$/.test(input)) {
        try {
          target = await guild.members.fetch(input);
        } catch (err) {
          target = null;
        }
      }
      
      if (!target) {
        const notFoundText = await getEventLang(userId, 'user_not_found');
        await voiceChannel.send(notFoundText);
        setTimeout(() => msg.delete().catch(() => {}), 3000);
        return;
      }
      
      if (target.id === user.id) {
        const selfKickText = await getEventLang(userId, 'ps_cannot_kick_self');
        await voiceChannel.send(selfKickText);
        setTimeout(() => msg.delete().catch(() => {}), 3000);
        return;
      }
      
      if (target.voice.channelId !== voiceChannel.id) {
        const notInRoomText = await getEventLang(userId, 'ps_not_in_room');
        await voiceChannel.send(notInRoomText);
        setTimeout(() => msg.delete().catch(() => {}), 3000);
        return;
      }
      
      try {
        await target.voice.disconnect('Kicked by channel owner');
        await voiceChannel.permissionOverwrites.edit(target.id, { 
          CONNECT: false 
        });
        
        const kickSuccessText = await getEventLang(userId, 'ps_kick_success', { target: target.user.tag });
        await voiceChannel.send(kickSuccessText);
        setTimeout(() => msg.delete().catch(() => {}), 3000);
      } catch (err) {
        const kickFailText = await getEventLang(userId, 'ps_kick_failed', { error: err.message });
        await voiceChannel.send(kickFailText);
      }
      collector.stop('ok');
    });
    
    collector.on('end', async (collected) => {
      if (collected.size === 0) {
        const timeoutText = await getEventLang(userId, 'ps_timeout');
        interaction.followUp({
          content: timeoutText,
          ephemeral: true
        }).catch(() => {});
      }
    });
  }

  // Odayı sil
  if (action === 'delete') {
    const deletingText = await getEventLang(userId, 'ps_deleting');
    await interaction.reply({ 
      content: deletingText,
      ephemeral: true 
    });
    
    try {
      await voiceChannel.delete('Deleted by channel owner');
    } catch (err) {
      console.error('Oda silinemedi:', err);
    }
    
    const newList = list.filter((x) => x.voiceId !== meta.voiceId);
    await db.set(listKey, newList);
  }
};
