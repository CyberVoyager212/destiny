const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { getEventLang } = require('../eventLang');

module.exports = async (client, member) => {
  const guildId = member.guild.id;

  const ggsConfig = (await client.db.get(`welcomegoodbye_${guildId}`)) || {};
  const ksUnregRoleId = await client.db.get(`kayitsizRol_${guildId}`);
  const ksAutoName = await client.db.get(`autoName_${guildId}`);
  const ksChannelId = await client.db.get(`kayitsizKanal_${guildId}`);
  const ksYetkiliRolId = await client.db.get(`yetkiliRol_${guildId}`);
  const ksMaleRolId = await client.db.get(`maleRol_${guildId}`);
  const ksFemaleRolId = await client.db.get(`femaleRol_${guildId}`);

  let inviterId = null;
  if (ggsConfig?.enabled && ggsConfig.inviteTracking) {
    try {
      const newInv = await member.guild.invites.fetch();
      const oldMap = client.invites.get(guildId) || new Map();

      let usedInvite = null;
      for (const inv of newInv.values()) {
        const prev = oldMap.get(inv.code);
        if (prev && inv.uses > prev.uses) {
          usedInvite = inv;
          break;
        }
      }

      if (usedInvite) {
        inviterId =
          usedInvite.inviter?.id ||
          oldMap.get(usedInvite.code)?.inviter ||
          null;
      }

      const updated = new Map();
      newInv.forEach((i) =>
        updated.set(i.code, { uses: i.uses, inviter: i.inviter?.id }),
      );
      client.invites.set(guildId, updated);
    } catch (err) {
      console.error('[MemberJoin] Invite tracking error:', err);
    }
  }

  try {
    if (inviterId) {
      await client.db.set(`inviter_${guildId}_${member.user.id}`, inviterId);
    } else {
      await client.db.set(`inviter_${guildId}_${member.user.id}`, 'unknown');
    }
  } catch (err) {
    console.error('[MemberJoin] inviter kaydedilemedi:', err);
  }

  const memberType = member.user.bot ? 'bot' : 'kullanıcı';

  let roleIdsToAdd = [];
  if (ksUnregRoleId) roleIdsToAdd.push(ksUnregRoleId);
  else if (ggsConfig?.enabled && ggsConfig.otorol?.[memberType]?.length) {
    roleIdsToAdd = roleIdsToAdd.concat(ggsConfig.otorol[memberType]);
  }

  if (roleIdsToAdd.length) {
    const validRoleIds = roleIdsToAdd.filter((id) =>
      member.guild.roles.cache.has(id),
    );
    if (validRoleIds.length) {
      member.roles
        .add(validRoleIds)
        .catch((err) =>
          console.error(`[AutoRole] ${member.user.tag} rol eklenemedi:`, err),
        );
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  let nickname = null;
  if (ggsConfig?.enabled && ggsConfig.otoisim?.[memberType]) {
    nickname = ggsConfig.otoisim[memberType];
  } else if (!member.user.bot && ksAutoName) {
    nickname = ksAutoName;
  }

  if (nickname) {
    member
      .setNickname(nickname)
      .catch((err) =>
        console.error(`[AutoName] ${member.user.tag} could not set nickname:`, err),
      );
    await new Promise((r) => setTimeout(r, 250));
  }

  if (ggsConfig?.enabled) {
    let text = ggsConfig.entryMessage || '';
    text = text
      .replace(/\$etiket/g, member.toString())
      .replace(/\$sayı/g, String(member.guild.memberCount))
      .replace(
        /\$katılım/g,
        member.joinedAt
          ? member.joinedAt.toLocaleDateString()
          : new Date().toLocaleDateString(),
      )
      .replace(
        /\$davet/g,
        inviterId && inviterId !== 'unknown' && inviterId !== 'Bilinmiyor'
          ? `<@${inviterId}>`
          : await getEventLang(member.id, 'unknown'),
      );

    let embed;
    const m = text.match(/\$embed;(.+)/);
    if (m) {
      embed = new MessageEmbed()
        .setTitle(m[1].trim())
        .setDescription(text.replace(/\$embed;(.+)/, '').trim())
        .setColor('GREEN');
      text = null;
    }

    const ch = member.guild.channels.cache.get(ggsConfig.incomingChannel);
    if (ch) {
      try {
        if (embed) await ch.send({ embeds: [embed] });
        else await ch.send(text);
      } catch (err) {
        console.error('[MemberJoin] Could not send join message:', err);
      }
    } else {
      console.warn(
        `[MemberJoin] incomingChannel bulunamadı: ${ggsConfig.incomingChannel}`,
      );
    }
  }

  if (!member.user.bot && ksUnregRoleId && ksChannelId && ksYetkiliRolId) {
    const kayitsizKanal = member.guild.channels.cache.get(ksChannelId);
    if (kayitsizKanal) {
      try {
        await sendRegistrationMenu(client, member, kayitsizKanal, {
          unregRoleId: ksUnregRoleId,
          yetkiliRolId: ksYetkiliRolId,
          maleRolId: ksMaleRolId,
          femaleRolId: ksFemaleRolId,
        });
      } catch (err) {
        console.error('[MemberJoin] Could not send registration menu:', err);
      }
    }
  }
};

async function sendRegistrationMenu(client, member, channel, config) {
  const { unregRoleId, yetkiliRolId, maleRolId, femaleRolId } = config;
  const userId = member.id;
  const genderMode = !!(maleRolId && femaleRolId);
  
  const titleText = await getEventLang(userId, 'reg_menu_title', { guildName: member.guild.name });
  const modeGenderText = await getEventLang(userId, 'reg_mode_gender');
  const modeNormalText = await getEventLang(userId, 'reg_mode_normal');
  const modeStr = genderMode ? modeGenderText : modeNormalText;
  const descText = await getEventLang(userId, 'reg_menu_desc', { member: String(member), mode: modeStr });

  const embed = new MessageEmbed()
    .setTitle(titleText)
    .setDescription(descText)
    .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
    .setColor('ORANGE')
    .setFooter({ text: await getEventLang(userId, 'reg_footer_member_id', { id: member.id }) })
    .setTimestamp();
  
  const maleBtnLabel = await getEventLang(userId, 'reg_btn_male');
  const femaleBtnLabel = await getEventLang(userId, 'reg_btn_female');
  const regBtnLabel = await getEventLang(userId, 'reg_btn_register');

  const row = new MessageActionRow().addComponents(
    genderMode 
      ? new MessageButton()
          .setCustomId(`kayit_erkek_${member.id}`)
          .setLabel(maleBtnLabel)
          .setStyle('PRIMARY')
      : new MessageButton()
          .setCustomId(`kayit_normal_${member.id}`)
          .setLabel(regBtnLabel)
          .setStyle('SUCCESS')
  );
  
  if (genderMode) {
    row.addComponents(
      new MessageButton()
        .setCustomId(`kayit_kadin_${member.id}`)
        .setLabel(femaleBtnLabel)
        .setStyle('DANGER')
    );
  }
  
  const menuMsg = await channel.send({ 
    content: `<@&${yetkiliRolId}>`,
    embeds: [embed], 
    components: [row] 
  });
  
  const collector = menuMsg.createMessageComponentCollector({
    filter: i => {
      const member = i.guild.members.cache.get(i.user.id);
      return member && member.roles.cache.has(yetkiliRolId);
    },
    time: 24 * 60 * 60 * 1000
  });
  
  collector.on('collect', async (interaction) => {
    const staffId = interaction.user.id;
    const targetMember = interaction.guild.members.cache.get(member.id);
    if (!targetMember) {
      const leftText = await getEventLang(staffId, 'reg_left');
      await interaction.reply({ 
        content: leftText, 
        ephemeral: true 
      });
      collector.stop();
      menuMsg.delete().catch(() => {});
      return;
    }
    
    if (!targetMember.roles.cache.has(unregRoleId)) {
      const alreadyText = await getEventLang(staffId, 'reg_already_registered');
      await interaction.reply({ 
        content: alreadyText, 
        ephemeral: true 
      });
      collector.stop();
      return;
    }
    
    const customId = interaction.customId;
    const gender = customId.includes('erkek') ? 'erkek' : 
                   customId.includes('kadin') ? 'kadın' : 'normal';
    
    await interaction.deferUpdate();
    
    const inputPromptText = await getEventLang(staffId, 'reg_input_prompt');
    await interaction.followUp({
      content: inputPromptText,
      ephemeral: true
    });
    
    const filter = m => m.author.id === interaction.user.id;
    const collected = await channel.awaitMessages({
      filter,
      max: 1,
      time: 120000,
      errors: ['time']
    }).catch(() => null);
    
    if (!collected) {
      const timeOutText = await getEventLang(staffId, 'ticket_time_out');
      await interaction.followUp({
        content: timeOutText,
        ephemeral: true
      });
      return;
    }
    
    const inputMsg = collected.first();
    const parts = inputMsg.content.split(',').map(p => p.trim());
    
    if (parts.length < 3) {
      const invalidFormatText = await getEventLang(staffId, 'reg_invalid_format');
      const errMsg = await channel.send(invalidFormatText);
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
      return;
    }
    
    const name = parts[0];
    const age = parseInt(parts[1], 10);
    const roleInput = parts[2];
    
    if (!name || isNaN(age)) {
      const invalidNameAgeText = await getEventLang(staffId, 'reg_invalid_name_age');
      const errMsg = await channel.send(invalidNameAgeText);
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
      return;
    }
    
    const roleIdMatch = roleInput.match(/^<@&(\d+)>$/);
    let memberRole = null;
    if (roleIdMatch) {
      memberRole = interaction.guild.roles.cache.get(roleIdMatch[1]);
    } else {
      memberRole = interaction.guild.roles.cache.get(roleInput) ||
                   interaction.guild.roles.cache.find(r => 
                     r.name.toLowerCase() === roleInput.toLowerCase()
                   );
    }
    
    if (!memberRole) {
      const roleNotFoundText = await getEventLang(staffId, 'reg_role_not_found');
      const errMsg = await channel.send(roleNotFoundText);
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
      return;
    }
    
    try {
      const newNick = `${name} ${age}`;
      await targetMember.setNickname(newNick).catch(() => {});
      
      await targetMember.roles.remove(unregRoleId).catch(() => {});
      
      const assigned = [];
      
      if (genderMode) {
        const genderRoleId = gender === 'erkek' ? maleRolId : femaleRolId;
        const genderRole = interaction.guild.roles.cache.get(genderRoleId);
        if (genderRole) {
          await targetMember.roles.add(genderRole);
          assigned.push(genderRole.name);
        }
      }
      
      await targetMember.roles.add(memberRole);
      assigned.push(memberRole.name);
      
      let assignedStr = assigned.join('`, `');
      if (assignedStr.length > 1800) {
        assignedStr = assignedStr.slice(0, 1797) + '…';
      }
      const regSuccessText = await getEventLang(staffId, 'reg_success', {
        targetMember: String(targetMember),
        newNick,
        assigned: assignedStr,
        staff: String(interaction.user),
      });

      const successMsg = await channel.send(regSuccessText);
      
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        successMsg.delete().catch(() => {});
      }, 30000);
      
      collector.stop();
      menuMsg.delete().catch(() => {});
      
    } catch (err) {
      console.error('[Register] Error:', err);
      const regErrorText = await getEventLang(staffId, 'reg_error');
      const errMsg = await channel.send(regErrorText);
      setTimeout(() => {
        inputMsg.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, 8000);
    }
  });
  
  collector.on('end', (collected, reason) => {
    if (reason === 'time') {
      menuMsg.delete().catch(() => {});
    }
  });
}
