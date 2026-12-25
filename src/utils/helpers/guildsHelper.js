const { MessageEmbed, MessageActionRow, MessageButton } = require('discord.js');
const { getUtilLang } = require('./utilLang');

const emojis = (() => {
  try { return require('../../emoji.json'); }
  catch (e) { return { bot: { succes: '✅', error: '❌' } }; }
})();

const SUCC = emojis.bot?.succes || '✅';
const ERR  = emojis.bot?.error  || '❌';
const DELETE_DELAY = 60_000;

async function descWithTimer(userId, desc, deleteAt) {
  const timerText = await getUtilLang(userId, 'status_menu_timer', { deleteAt });
  return `${desc}\n\n${timerText}`;
}

async function handleGuildsFlow(client, interaction, menuMsg, userMsg, timer) {
  const userId = interaction.user.id;
  timer.reset(DELETE_DELAY);

  const guilds = client.guilds.cache.map(g => g).slice(0, 10);
  if (guilds.length === 0) {
    const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const noGuildsText = await getUtilLang(userId, 'guilds_no_guilds', { ERR });
    const errE = new MessageEmbed()
      .setColor('#e74c3c')
      .setDescription(await descWithTimer(userId, noGuildsText, da));
    await menuMsg.edit({ embeds: [errE], components: [] });
    return;
  }

  const nums = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
  const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);

  const titleText = await getUtilLang(userId, 'guilds_title');
  const descTitle = await getUtilLang(userId, 'guilds_desc');
  
  let listStr = descTitle + '\n\n';
  for (let i = 0; i < guilds.length; i++) {
    const g = guilds[i];
    const membersText = await getUtilLang(userId, 'guilds_members', { count: g.memberCount });
    listStr += `${nums[i]}  **${g.name}**\n${membersText}\n\n`;
  }

  const embed = new MessageEmbed()
    .setTitle(titleText)
    .setColor('#3498db')
    .setDescription(await descWithTimer(userId, listStr.trim(), da));

  const row = new MessageActionRow();
  guilds.forEach((g, i) => {
    row.addComponents(
      new MessageButton()
        .setCustomId(`leave_${i}`)
        .setLabel(nums[i])
        .setStyle('DANGER')
    );
  });

  await menuMsg.edit({ embeds: [embed], components: [row] });

  let leaveI;
  try {
    leaveI = await menuMsg.awaitMessageComponent({
      filter: i => i.user.id === interaction.user.id && i.customId.startsWith('leave_'),
      componentType: 'BUTTON', time: DELETE_DELAY,
    });
  } catch {
    timer.cancel(); menuMsg.delete().catch(() => {}); userMsg?.delete().catch(() => {}); return;
  }

  timer.reset(DELETE_DELAY);
  const idx = parseInt(leaveI.customId.split('_')[1]);
  const targetGuild = guilds[idx];

  if (!targetGuild) {
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const notFoundText = await getUtilLang(userId, 'guilds_not_found', { ERR });
    const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, notFoundText, da2));
    await leaveI.update({ embeds: [errE], components: [] });
    return;
  }

  try {
    await targetGuild.leave();
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const leftText = await getUtilLang(userId, 'guilds_left_success', { SUCC, guildName: targetGuild.name });
    const succE = new MessageEmbed()
      .setColor('#2ecc71')
      .setDescription(await descWithTimer(userId, leftText, da2));
    await leaveI.update({ embeds: [succE], components: [] });
  } catch (err) {
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const errText = await getUtilLang(userId, 'guilds_leave_error', { ERR, error: err?.message || String(err) });
    const errE = new MessageEmbed()
      .setColor('#e74c3c')
      .setDescription(await descWithTimer(userId, errText, da2));
    await leaveI.update({ embeds: [errE], components: [] });
  }
}

module.exports = { handleGuildsFlow };
