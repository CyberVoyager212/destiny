const { MessageEmbed } = require('discord.js');
const { getEventLang } = require('../eventLang');

module.exports = async (client, member) => {
  const guildId = member.guild.id;
  let cfg;
  try {
    cfg = await client.db.get(`welcomegoodbye_${guildId}`);
  } catch (err) {
    console.error('[MemberLeave] could not read welcomegoodbye config:', err);
    return;
  }
  if (!cfg?.enabled) return;

  let inviterId = null;
  try {
    inviterId = await client.db.get(`inviter_${guildId}_${member.user.id}`);
    await client.db.delete(`inviter_${guildId}_${member.user.id}`);
  } catch (err) {
    console.error('[MemberLeave] Could not read/delete inviter:', err);
  }

  let text = (cfg.exitMessage || '')
    .replace(/\$etiket/g, member.user.tag)
    .replace(/\$sayı/g, String(member.guild.memberCount))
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
      .setColor('ORANGE');
    text = null;
  }

  const ch = member.guild.channels.cache.get(cfg.outgoingChannel);
  if (!ch) {
    console.warn(`[MemberLeave] outgoingChannel not found: ${cfg.outgoingChannel}`);
    return;
  }
  try {
    if (embed) await ch.send({ embeds: [embed] });
    else await ch.send(text);
  } catch (err) {
    console.error('[MemberLeave] Could not send leave message:', err);
  }
};
