const { MessageEmbed, MessageActionRow, MessageSelectMenu, MessageButton } = require('discord.js');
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

function ensureStopAll(client) {
  if (typeof client.stopCustomStatusLoop === 'function')
    try { client.stopCustomStatusLoop(); } catch {}
  if (typeof client.stopStatusLoop === 'function')
    try { client.stopStatusLoop(); } catch {}
  if (client.customStatusLoop)
    try { clearInterval(client.customStatusLoop); client.customStatusLoop = null; } catch {}
  if (client.statusLoop)
    try { clearInterval(client.statusLoop); client.statusLoop = null; } catch {}
}

async function actLabel(userId, actType) {
  return getUtilLang(userId, `status_act_${actType}`);
}

async function handleStatusFlow(client, interaction, menuMsg, userMsg, timer) {
  const userId = interaction.user.id;
  timer.reset(DELETE_DELAY);
  const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);

  const statRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('status_online').setEmoji(emojis.bot?.online || '🟢').setLabel(await getUtilLang(userId, 'status_btn_online')).setStyle('SUCCESS'),
    new MessageButton().setCustomId('status_idle').setEmoji(emojis.bot?.idle || '🟡').setLabel(await getUtilLang(userId, 'status_btn_idle')).setStyle('SECONDARY'),
    new MessageButton().setCustomId('status_dnd').setEmoji(emojis.bot?.dnd || '🔴').setLabel(await getUtilLang(userId, 'status_btn_dnd')).setStyle('DANGER'),
    new MessageButton().setCustomId('status_invisible').setEmoji(emojis.bot?.invisible || '⚫').setLabel(await getUtilLang(userId, 'status_btn_invisible')).setStyle('SECONDARY'),
  );

  const titleText = await getUtilLang(userId, 'status_title');
  const descRaw = await getUtilLang(userId, 'status_desc');
  const descFormatted = await descWithTimer(userId, descRaw, da);

  const e = new MessageEmbed()
    .setTitle(titleText)
    .setColor('#3498db')
    .setDescription(descFormatted);

  await menuMsg.edit({ embeds: [e], components: [statRow] });

  let stI;
  try {
    stI = await menuMsg.awaitMessageComponent({
      filter: i => i.user.id === interaction.user.id && i.customId.startsWith('status_'),
      componentType: 'BUTTON', time: DELETE_DELAY,
    });
  } catch {
    timer.cancel(); menuMsg.delete().catch(() => {}); userMsg?.delete().catch(() => {}); return;
  }

  timer.reset(DELETE_DELAY);
  const status = stI.customId.replace('status_', '');

  try {
    await client.user.setStatus(status);
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const statusLabel = await getUtilLang(userId, `status_btn_${status}`);
    const succRaw = await getUtilLang(userId, 'status_success', { SUCC, status: statusLabel });
    const succE = new MessageEmbed().setColor('#2ecc71').setDescription(await descWithTimer(userId, succRaw, da2));
    await stI.update({ embeds: [succE], components: [] });
  } catch (err) {
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const errRaw = await getUtilLang(userId, 'status_error', { ERR, error: err?.message || String(err) });
    const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, errRaw, da2));
    await stI.update({ embeds: [errE], components: [] });
  }
}

async function handleToggleFlow(client, interaction, menuMsg, userMsg, timer) {
  const userId = interaction.user.id;
  timer.reset(DELETE_DELAY);
  const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);

  const actTypes = ['playing', 'streaming', 'listening', 'watching'];
  const actOptions = await Promise.all(
    actTypes.map(async (type) => ({
      label: await getUtilLang(userId, `status_act_${type}`),
      emoji: { playing: '🎮', streaming: '📺', listening: '🎵', watching: '👀' }[type],
      value: type,
      description: await getUtilLang(userId, `status_act_${type}_desc`),
    })),
  );

  const selectRow = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('st_toggle_type')
      .setPlaceholder(await getUtilLang(userId, 'status_toggle_placeholder'))
      .addOptions(actOptions),
  );

  const titleText = await getUtilLang(userId, 'status_single_title');
  const descRaw = await getUtilLang(userId, 'status_single_desc');
  const descFormatted = await descWithTimer(userId, descRaw, da);

  const e = new MessageEmbed()
    .setTitle(titleText)
    .setColor('#5865f2')
    .setDescription(descFormatted);

  await menuMsg.edit({ embeds: [e], components: [selectRow] });

  let typeI;
  try {
    typeI = await menuMsg.awaitMessageComponent({
      filter: i => i.user.id === interaction.user.id && i.customId === 'st_toggle_type',
      componentType: 'SELECT_MENU', time: DELETE_DELAY,
    });
  } catch {
    timer.cancel(); menuMsg.delete().catch(() => {}); userMsg?.delete().catch(() => {}); return;
  }

  timer.reset(DELETE_DELAY);
  const actType = typeI.values[0];
  const da2 = Math.floor((Date.now() + 30000) / 1000);

  const actTypeLabel = await actLabel(userId, actType);
  const askRaw = await getUtilLang(userId, 'status_ask_msg', { actType: actTypeLabel });
  const askEmbed = new MessageEmbed()
    .setTitle(`🔄  ${actTypeLabel}`)
    .setColor('#5865f2')
    .setDescription(await descWithTimer(userId, askRaw, da2));

  await typeI.update({ embeds: [askEmbed], components: [] });

  let col;
  try {
    col = await menuMsg.channel.awaitMessages({ filter: m => m.author.id === interaction.user.id, max: 1, time: 30000, errors: ['time'] });
  } catch {
    timer.reset(DELETE_DELAY);
    const da3 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const timeOutRaw = await getUtilLang(userId, 'status_timeout');
    const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, timeOutRaw, da3));
    await menuMsg.edit({ embeds: [errE], components: [] }); return;
  }

  const rep = col.first();
  const text = rep.content.trim();
  await rep.delete().catch(() => {});

  try {
    ensureStopAll(client);
    await client.user.setActivity(text, {
      type: actType.toUpperCase(),
      url: actType === 'streaming' ? 'https://twitch.tv/' : undefined,
    });

    timer.reset(DELETE_DELAY);
    const da3 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const setSuccessRaw = await getUtilLang(userId, 'status_set_success', { SUCC, actType: actTypeLabel, text });
    const succE = new MessageEmbed()
      .setColor('#2ecc71')
      .setDescription(await descWithTimer(userId, setSuccessRaw, da3));
    await menuMsg.edit({ embeds: [succE], components: [] });
  } catch (err) {
    timer.reset(DELETE_DELAY);
    const da3 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const errRaw = await getUtilLang(userId, 'status_error', { ERR, error: err?.message || String(err) });
    const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, errRaw, da3));
    await menuMsg.edit({ embeds: [errE], components: [] });
  }
}

async function handleLoopFlow(client, interaction, menuMsg, userMsg, timer) {
  const userId = interaction.user.id;
  timer.reset(DELETE_DELAY);
  const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);

  const loopRow = new MessageActionRow().addComponents(
    new MessageButton().setCustomId('lp_create').setEmoji(emojis.bot?.ekle || '➕').setLabel(await getUtilLang(userId, 'status_loop_btn_create_label')).setStyle('SUCCESS'),
    new MessageButton().setCustomId('lp_stop').setEmoji(emojis.bot?.stop || '⏸️').setLabel(await getUtilLang(userId, 'status_loop_btn_stop_label')).setStyle('DANGER'),
    new MessageButton().setCustomId('lp_reset').setEmoji(emojis.bot?.reset || '🔄').setLabel(await getUtilLang(userId, 'status_loop_btn_reset_label')).setStyle('SECONDARY'),
  );

  const loopTitle = await getUtilLang(userId, 'status_loop_title');
  const loopBtnDesc = await getUtilLang(userId, 'status_loop_btn_create');

  const e = new MessageEmbed()
    .setTitle(loopTitle)
    .setColor('#e67e22')
    .setDescription(await descWithTimer(
      userId,
      '```\n' + loopBtnDesc + '\n```',
      da
    ));

  await menuMsg.edit({ embeds: [e], components: [loopRow] });

  let lpI;
  try {
    lpI = await menuMsg.awaitMessageComponent({
      filter: i => i.user.id === interaction.user.id && ['lp_create','lp_stop','lp_reset'].includes(i.customId),
      componentType: 'BUTTON', time: DELETE_DELAY,
    });
  } catch {
    timer.cancel(); menuMsg.delete().catch(() => {}); userMsg?.delete().catch(() => {}); return;
  }

  timer.reset(DELETE_DELAY);
  const lpAction = lpI.customId;

  if (lpAction === 'lp_create') {
    const da2 = Math.floor((Date.now() + 60000) / 1000);
    const loopAskRaw = await getUtilLang(userId, 'status_loop_ask');
    const askE = new MessageEmbed()
      .setTitle('➕  ' + loopTitle)
      .setColor('#2ecc71')
      .setDescription(await descWithTimer(userId, loopAskRaw, da2));

    await lpI.update({ embeds: [askE], components: [] });

    let col;
    try {
      col = await menuMsg.channel.awaitMessages({ filter: m => m.author.id === interaction.user.id, max: 1, time: 60000, errors: ['time'] });
    } catch {
      timer.reset(DELETE_DELAY);
      const da3 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
      const timeOutRaw = await getUtilLang(userId, 'status_timeout');
      const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, timeOutRaw, da3));
      await menuMsg.edit({ embeds: [errE], components: [] }); return;
    }

    const rep = col.first();
    const raw = rep.content.trim();
    await rep.delete().catch(() => {});

    const parts = raw.split(';').map(p => p.trim()).filter(Boolean);
    const list = [];
    const ACT = ['playing', 'streaming', 'listening', 'watching'];
    const STAT = ['online', 'idle', 'dnd', 'invisible'];

    for (const p of parts) {
      const toks = p.split(/\s+/);
      const t = toks.shift()?.toLowerCase();
      const txt = toks.join(' ').trim();
      if (!t) continue;
      if (ACT.includes(t)) {
        if (!txt) continue;
        list.push({ kind: 'activity', type: t.toUpperCase(), name: txt });
      } else if (STAT.includes(t)) {
        list.push({ kind: 'status', status: t });
      }
    }

    timer.reset(DELETE_DELAY);
    const da3 = Math.floor((Date.now() + DELETE_DELAY) / 1000);

    if (list.length === 0) {
      const noItemsRaw = await getUtilLang(userId, 'status_loop_no_items');
      const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, noItemsRaw, da3));
      await menuMsg.edit({ embeds: [errE], components: [] }); return;
    }

    try {
      if (typeof client.stopStatusLoop === 'function') client.stopStatusLoop();
      if (client.statusLoop) { clearInterval(client.statusLoop); client.statusLoop = null; }
      if (typeof client.startCustomStatusLoop === 'function') {
        client.startCustomStatusLoop(list, 5000);
      } else {
        if (client.customStatusLoop) { clearInterval(client.customStatusLoop); client.customStatusLoop = null; }
        let idx = 0;
        const apply = async () => {
          const cur = list[idx];
          try {
            if (cur.kind === 'activity')
              await client.user.setActivity(cur.name, { type: cur.type, url: cur.type === 'STREAMING' ? 'https://twitch.tv/' : undefined });
            else
              await client.user.setStatus(cur.status);
          } catch {}
          idx = (idx + 1) % list.length;
        };
        apply();
        client.customStatusLoop = setInterval(apply, 5000);
      }
      const startSuccRaw = await getUtilLang(userId, 'status_loop_start_success', { SUCC, count: list.length });
      const succE = new MessageEmbed().setColor('#2ecc71').setDescription(await descWithTimer(userId, startSuccRaw, da3));
      await menuMsg.edit({ embeds: [succE], components: [] });
    } catch (err) {
      const startFailRaw = await getUtilLang(userId, 'status_loop_start_fail', { ERR, error: err?.message || String(err) });
      const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, startFailRaw, da3));
      await menuMsg.edit({ embeds: [errE], components: [] });
    }
    return;
  }

  if (lpAction === 'lp_stop') {
    if (typeof client.stopCustomStatusLoop === 'function') client.stopCustomStatusLoop();
    if (client.customStatusLoop) { clearInterval(client.customStatusLoop); client.customStatusLoop = null; }

    timer.reset(DELETE_DELAY);
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const stopSuccRaw = await getUtilLang(userId, 'status_loop_stop_success', { SUCC });
    const succE = new MessageEmbed().setColor('#2ecc71').setDescription(await descWithTimer(userId, stopSuccRaw, da2));
    await lpI.update({ embeds: [succE], components: [] });
    return;
  }

  if (lpAction === 'lp_reset') {
    if (typeof client.stopCustomStatusLoop === 'function') client.stopCustomStatusLoop();
    if (client.customStatusLoop) { clearInterval(client.customStatusLoop); client.customStatusLoop = null; }

    timer.reset(DELETE_DELAY);
    const da2 = Math.floor((Date.now() + DELETE_DELAY) / 1000);

    if (typeof client.startStatusLoop === 'function') {
      client.startStatusLoop(client.defaultStatuses || []);
      const resetSuccRaw = await getUtilLang(userId, 'status_loop_reset_success', { SUCC });
      const succE = new MessageEmbed().setColor('#2ecc71').setDescription(await descWithTimer(userId, resetSuccRaw, da2));
      await lpI.update({ embeds: [succE], components: [] });
    } else {
      const notSuppRaw = await getUtilLang(userId, 'status_loop_reset_not_supported', { ERR });
      const errE = new MessageEmbed().setColor('#e74c3c').setDescription(await descWithTimer(userId, notSuppRaw, da2));
      await lpI.update({ embeds: [errE], components: [] });
    }
  }
}

module.exports = {
  handleStatusFlow,
  handleToggleFlow,
  handleLoopFlow,
};
