const fs = require('fs');
const { getLang } = require('../utils/helpers/languageHelper.js');
const path = require('path');
const {
  MessageEmbed,
  MessageActionRow,
  MessageButton,
  MessageSelectMenu,
} = require('discord.js');
const emojis = require('../emoji.json');
const botConfig = require('../botConfig.js');
const {
  handleStatusFlow,
  handleToggleFlow,
  handleLoopFlow,
} = require('../utils/helpers/statusHelper.js');
const { handleGuildsFlow } = require('../utils/helpers/guildsHelper.js');
const SUCC = (emojis.bot && emojis.bot.succes) || '✅';
const ERR = (emojis.bot && emojis.bot.error) || '❌';

const DELETE_DELAY = 60_000; // ms — menü etkileşimsiz kalırsa silinir
const CMD = 'botmanagement';

// ─── Yetki ───────────────────────────────────────────────────────────────────
function getOwnerId(client) {
  return (client.config && client.config.ownerId) || botConfig.ownerId;
}
function isOwner(client, userId) {
  return userId === getOwnerId(client);
}
function isAdmin(client, userId) {
  const admins = (client.config && client.config.admins) || [];
  return isOwner(client, userId) || admins.includes(userId);
}

function makeT(userId) {
  return async (key, placeholders = {}) => getLang(userId, CMD, key, placeholders);
}

// ─── Timer yardımcısı — sıfırlanabilir ───────────────────────────────────────
function makeTimer(ms, ...msgs) {
  let handle = setTimeout(() => {
    for (const m of msgs) m?.delete().catch(() => {});
  }, ms);
  return {
    reset(newMs = ms) {
      clearTimeout(handle);
      handle = setTimeout(() => {
        for (const m of msgs) m?.delete().catch(() => {});
      }, newMs);
    },
    cancel() {
      clearTimeout(handle);
    },
  };
}

// ─── Embed yardımcıları ───────────────────────────────────────────────────────
/** deleteAt: Unix saniye cinsinden silinme zamanı */
async function footerWithTimer(client, deleteAt, t) {
  return {
    text: await t('footer_bot_mgmt', { username: client.user.username }),
  };
}

async function descWithTimer(desc, deleteAt, t) {
  return `${desc}\n\n🗑️  ${await t('menu_deletes', { time: `<t:${deleteAt}:R>` })}`;
}

async function successEmbed(client, desc, deleteAt, t, color = '#2ecc71') {
  return new MessageEmbed()
    .setColor(color)
    .setDescription(await descWithTimer(`${SUCC}  ${desc}`, deleteAt, t))
    .setFooter(await footerWithTimer(client, deleteAt, t));
}

async function errEmbed(client, desc, deleteAt, t) {
  return new MessageEmbed()
    .setColor('#e74c3c')
    .setDescription(await descWithTimer(`${ERR}  ${desc}`, deleteAt, t))
    .setFooter(await footerWithTimer(client, deleteAt, t));
}

// ─── Restart / Shutdown ───────────────────────────────────────────────────────
async function doRestart(client, message, t) {
  const ts = Math.floor(Date.now() / 1000) + 5;
  const msg = await message.channel.send(
    `${SUCC} | ${await t('restarting', { time: `<t:${ts}:R>` })}`,
  );
  await client.db.set('restart_pending_delete', {
    channelId: message.channel.id,
    guildId: message.guild.id,
    userMessageId: message.id,
    botMessageId: msg.id,
  });
  fs.writeFileSync(path.join(__dirname, '..', 'restart.txt'), 'restart');
}

async function doShutdown(client, message) {
  await message.delete().catch(() => {});
  const base = path.join(__dirname, '..');
  try {
    fs.writeFileSync(path.join(base, 'launcher.stop'), String(Date.now()));
  } catch {}
  for (const f of ['launcher.pid', 'cmd.pid']) {
    try {
      const p = path.join(base, f);
      if (fs.existsSync(p)) {
        const pid = parseInt(fs.readFileSync(p, 'utf8').trim(), 10);
        if (pid && pid !== process.pid)
          try {
            process.kill(pid);
          } catch {}
      }
    } catch {}
  }
  try {
    if (typeof client.destroy === 'function') await client.destroy();
  } catch {}
  process.exit(0);
}

// ─── Bakım yardımcıları ───────────────────────────────────────────────────────
async function getKapaliKomutlar(db) {
  const rows = await db.all();
  return rows
    .filter((r) => r.id.startsWith('kapaliKomut_'))
    .map((r) => r.id.replace('kapaliKomut_', ''));
}

async function komutEkle(client, db, name, t) {
  let hedef = null;
  const target = name.toLowerCase();
  client.commands.forEach((cmd) => {
    if (cmd.help?.name?.toLowerCase() === target) hedef = cmd;
    if ((cmd.help?.aliases || []).map((a) => a.toLowerCase()).includes(target))
      hedef = cmd;
  });
  if (!hedef?.help)
    return { ok: false, reason: await t('error_cmd_not_found', { name }) };
  const ana = hedef.help.name.toLowerCase();
  if (['botmanagement', 'bm'].includes(ana))
    return { ok: false, reason: await t('error_cannot_disable_mgmt') };
  await db.set(`kapaliKomut_${ana}`, true);
  for (const a of hedef.help.aliases || [])
    await db.set(`kapaliKomut_${a.toLowerCase()}`, true);
  return { ok: true, name: ana };
}

async function komutSil(db, name) {
  await db.delete(`kapaliKomut_${name.toLowerCase()}`);
}

// ─── KOMUT AKIŞI ─────────────────────────────────────────────────────────────
async function handleKomutFlow(
  client,
  interaction,
  menuMsg,
  userMsg,
  db,
  userId,
  channel,
  timer,
  t,
) {
  timer.reset(DELETE_DELAY);
  const deleteAt = Math.floor((Date.now() + DELETE_DELAY) / 1000);

  const actionRow = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('ky_ekle')
      .setEmoji(emojis.bot?.ekle || '➕')
      .setLabel(await t('btn_add'))
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('ky_sil')
      .setEmoji(emojis.bot?.sil || '🗑️')
      .setLabel(await t('btn_remove'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('ky_liste')
      .setEmoji(emojis.bot?.liste || '📋')
      .setLabel(await t('btn_list'))
      .setStyle('SECONDARY'),
  );

  const embed = new MessageEmbed()
    .setTitle(await t('cmd_mgmt_title'))
    .setColor('#3498db')
    .setDescription(
      await descWithTimer(await t('cmd_mgmt_desc'), deleteAt, t),
    )
    .setFooter(await footerWithTimer(client, deleteAt, t));

  await menuMsg.edit({ embeds: [embed], components: [actionRow] });

  let acI;
  try {
    acI = await menuMsg.awaitMessageComponent({
      filter: (i) =>
        i.user.id === userId &&
        ['ky_ekle', 'ky_sil', 'ky_liste'].includes(i.customId),
      componentType: 'BUTTON',
      time: DELETE_DELAY,
    });
  } catch {
    timer.cancel();
    menuMsg.delete().catch(() => {});
    userMsg?.delete().catch(() => {});
    return;
  }

  timer.reset(DELETE_DELAY);
  await acI.deferUpdate();
  const action = acI.customId;

  // ── EKLE ──────────────────────────────────────────────────────────────────
  if (action === 'ky_ekle') {
    let da = Math.floor((Date.now() + 30000) / 1000);
    const sorEmbed = new MessageEmbed()
      .setTitle(await t('add_maint_title'))
      .setColor('#e74c3c')
      .setDescription(
        await descWithTimer(await t('add_maint_desc'), da, t),
      )
      .setFooter(await footerWithTimer(client, da, t));
    await menuMsg.edit({ embeds: [sorEmbed], components: [] });

    let col;
    try {
      col = await channel.awaitMessages({
        filter: (m) => m.author.id === userId,
        max: 1,
        time: 30000,
        errors: ['time'],
      });
    } catch {
      timer.reset(DELETE_DELAY);
      da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
      await menuMsg.edit({
        embeds: [await errEmbed(client, await t('timeout_cancelled'), da, t)],
        components: [],
      });
      return;
    }

    const rep = col.first();
    const komutAdi = rep.content.trim();
    await rep.delete().catch(() => {});

    timer.reset(DELETE_DELAY);
    da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const result = await komutEkle(client, db, komutAdi, t);
    const resE = result.ok
      ? await successEmbed(
          client,
          await t('cmd_put_maint', { name: result.name }),
          da,
          t,
          '#e74c3c',
        )
      : await errEmbed(client, result.reason, da, t);
    await menuMsg.edit({ embeds: [resE], components: [] });
    return;
  }

  // ── SİL ───────────────────────────────────────────────────────────────────
  if (action === 'ky_sil') {
    const kap = await getKapaliKomutlar(db);
    if (!kap.length) {
      timer.reset(DELETE_DELAY);
      const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
      await menuMsg.edit({
        embeds: [await errEmbed(client, await t('no_cmds_maint'), da, t)],
        components: [],
      });
      return;
    }

    let da = Math.floor((Date.now() + 30000) / 1000);
    const list = kap.map((c, i) => `**${i + 1}.** \`${c}\``).join('\n');
    const silEmbed = new MessageEmbed()
      .setTitle(await t('remove_maint_title'))
      .setColor('#3498db')
      .setDescription(
        await descWithTimer(await t('remove_maint_desc', { list }), da, t),
      )
      .setFooter(await footerWithTimer(client, da, t));
    await menuMsg.edit({ embeds: [silEmbed], components: [] });

    let col;
    try {
      col = await channel.awaitMessages({
        filter: (m) => m.author.id === userId,
        max: 1,
        time: 30000,
        errors: ['time'],
      });
    } catch {
      timer.reset(DELETE_DELAY);
      da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
      await menuMsg.edit({
        embeds: [await errEmbed(client, await t('timeout_cancelled'), da, t)],
        components: [],
      });
      return;
    }

    const rep = col.first();
    const hedef = rep.content.trim().toLowerCase();
    await rep.delete().catch(() => {});

    timer.reset(DELETE_DELAY);
    da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    if (!kap.includes(hedef)) {
      await menuMsg.edit({
        embeds: [
          await errEmbed(
            client,
            await t('cmd_not_in_maint', { name: hedef }),
            da,
            t,
          ),
        ],
        components: [],
      });
      return;
    }
    await komutSil(db, hedef);
    await menuMsg.edit({
      embeds: [
        await successEmbed(
          client,
          await t('cmd_removed_maint', { name: hedef }),
          da,
          t,
          '#2ecc71',
        ),
      ],
      components: [],
    });
    return;
  }

  // ── LİSTE ─────────────────────────────────────────────────────────────────
  if (action === 'ky_liste') {
    timer.reset(DELETE_DELAY);
    const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
    const kap = await getKapaliKomutlar(db);
    const list = kap.map((c, i) => `**${i + 1}.** \`${c}\``).join('\n');
    const listeEmbed = new MessageEmbed()
      .setTitle(await t('list_maint_title'))
      .setColor(kap.length ? '#e74c3c' : '#2ecc71')
      .setDescription(
        await descWithTimer(
          kap.length
            ? await t('list_maint_header', { list })
            : await t('no_cmds_maint'),
          da,
          t,
        ),
      )
      .setFooter(await footerWithTimer(client, da, t));
    await menuMsg.edit({ embeds: [listeEmbed], components: [] });
  }
}

// ─── BAKIM AKIŞI ─────────────────────────────────────────────────────────────
async function handleBakimFlow(client, interaction, menuMsg, userMsg, timer, t) {
  timer.reset(DELETE_DELAY);
  let deleteAt = Math.floor((Date.now() + DELETE_DELAY) / 1000);

  const db = client.db;
  const userId = interaction.user.id;
  const channel = interaction.channel;
  const aiK = Boolean(await db.get('bakim_aiKapali'));
  const botK = Boolean(await db.get('bakim_botKapali'));

  const statusClosed = await t('status_closed');
  const statusOpen = await t('status_open');

  const bakimEmbed = new MessageEmbed()
    .setTitle(await t('maint_title'))
    .setColor('#e67e22')
    .setDescription(
      await descWithTimer(
        await t('maint_status_block', {
          ai: aiK ? statusClosed : statusOpen,
          bot: botK ? statusClosed : statusOpen,
        }),
        deleteAt,
        t,
      ),
    )
    .setFooter(await footerWithTimer(client, deleteAt, t));

  const row = new MessageActionRow().addComponents(
    new MessageSelectMenu()
      .setCustomId('by_bakim_cat')
      .setPlaceholder(await t('select_category'))
      .addOptions([
        {
          label: await t('cat_ai'),
          emoji: '🤖',
          value: 'ai',
          description: aiK
            ? await t('cat_desc_closed')
            : await t('cat_desc_open'),
        },
        {
          label: await t('cat_bot'),
          emoji: '🤖',
          value: 'bot',
          description: botK
            ? await t('cat_desc_closed')
            : await t('cat_desc_open'),
        },
        {
          label: await t('cat_cmd'),
          emoji: '📦',
          value: 'command',
          description: await t('cat_cmd_desc'),
        },
        {
          label: await t('cat_status'),
          emoji: '📊',
          value: 'status',
          description: await t('cat_status_desc'),
        },
      ]),
  );

  await interaction.update({ embeds: [bakimEmbed], components: [row] });

  let catI;
  try {
    catI = await menuMsg.awaitMessageComponent({
      filter: (i) => i.user.id === userId && i.customId === 'by_bakim_cat',
      componentType: 'SELECT_MENU',
      time: DELETE_DELAY,
    });
  } catch {
    timer.cancel();
    menuMsg.delete().catch(() => {});
    userMsg?.delete().catch(() => {});
    return;
  }

  timer.reset(DELETE_DELAY);
  deleteAt = Math.floor((Date.now() + DELETE_DELAY) / 1000);
  const cat = catI.values[0];
  await catI.deferUpdate();

  // ── STATUS ─────────────────────────────────────────────────────────────────
  if (cat === 'status') {
    const kap = await getKapaliKomutlar(db);
    const closedShort = await t('status_closed_short');
    const openShort = await t('status_open_short');
    const e = new MessageEmbed()
      .setTitle(await t('maint_status_title'))
      .setColor(botK || aiK ? '#e67e22' : '#2ecc71')
      .addField(await t('field_bot'), botK ? closedShort : openShort, true)
      .addField(await t('field_ai'), aiK ? closedShort : openShort, true)
      .addField(
        await t('field_maint_cmds'),
        kap.length
          ? kap.map((c) => `\`${c}\``).join(', ')
          : await t('none'),
      )
      .setDescription(`🗑️  ${await t('menu_deletes', { time: `<t:${deleteAt}:R>` })}`)
      .setFooter(await footerWithTimer(client, deleteAt, t));
    await menuMsg.edit({ embeds: [e], components: [] });
    return;
  }

  // ── AI toggle ──────────────────────────────────────────────────────────────
  if (cat === 'ai') {
    if (aiK) await db.delete('bakim_aiKapali');
    else await db.set('bakim_aiKapali', true);
    await menuMsg.edit({
      embeds: [
        await successEmbed(
          client,
          aiK ? await t('ai_opened') : await t('ai_closed'),
          deleteAt,
          t,
          aiK ? '#2ecc71' : '#e74c3c',
        ),
      ],
      components: [],
    });
    return;
  }

  // ── BOT toggle ─────────────────────────────────────────────────────────────
  if (cat === 'bot') {
    if (botK) await db.delete('bakim_botKapali');
    else await db.set('bakim_botKapali', true);
    await menuMsg.edit({
      embeds: [
        await successEmbed(
          client,
          botK ? await t('bot_opened') : await t('bot_closed'),
          deleteAt,
          t,
          botK ? '#2ecc71' : '#e74c3c',
        ),
      ],
      components: [],
    });
    return;
  }

  // ── COMMAND ────────────────────────────────────────────────────────────────
  if (cat === 'command') {
    await handleKomutFlow(
      client,
      catI,
      menuMsg,
      userMsg,
      db,
      userId,
      channel,
      timer,
      t,
    );
  }
}

// ─── ANA MENÜ ─────────────────────────────────────────────────────────────────
async function showMenu(client, message, t) {
  const db = client.db;
  const aiK = Boolean(await db.get('bakim_aiKapali'));
  const botK = Boolean(await db.get('bakim_botKapali'));
  const kap = await getKapaliKomutlar(db);

  const deleteAt = Math.floor((Date.now() + DELETE_DELAY) / 1000);
  const labelClosed = await t('label_closed');
  const labelOpen = await t('label_open');
  const labelActive = await t('label_active');
  const labelStopped = await t('label_stopped');

  const buildMainEmbed = async (da) =>
    new MessageEmbed()
      .setAuthor({
        name: await t('main_author', { username: client.user.username }),
        iconURL: client.user.displayAvatarURL(),
      })
      .setColor('#2f3136')
      .setThumbnail(client.user.displayAvatarURL())
      .setDescription(
        await t('main_desc', {
          ai: aiK
            ? `\u001b[1;31m${labelClosed}\u001b[0m`
            : `\u001b[1;32m${labelOpen}\u001b[0m`,
          bot: botK
            ? `\u001b[1;31m${labelClosed}\u001b[0m`
            : `\u001b[1;32m${labelOpen}\u001b[0m`,
          cmdCount: String(kap.length),
          guildCount: String(client.guilds.cache.size),
          loop: client.customStatusLoop
            ? `\u001b[1;32m${labelActive}\u001b[0m`
            : `\u001b[1;31m${labelStopped}\u001b[0m`,
          time: `<t:${da}:R>`,
        }),
      )
      .setFooter({
        text: await t('footer_opened_by', {
          name: message.member.displayName,
        }),
        iconURL: message.author.displayAvatarURL({ dynamic: true }),
      });

  const row = new MessageActionRow().addComponents(
    new MessageButton()
      .setCustomId('by_restart')
      .setEmoji(emojis.bot?.restart || '🔁')
      .setLabel(await t('btn_restart'))
      .setStyle('SUCCESS'),
    new MessageButton()
      .setCustomId('by_shutdown')
      .setEmoji(emojis.bot?.shutdown || '⛔')
      .setLabel(await t('btn_shutdown'))
      .setStyle('DANGER'),
    new MessageButton()
      .setCustomId('by_bakim')
      .setEmoji(emojis.bot?.bakim || '🛠️')
      .setLabel(await t('btn_maintenance'))
      .setStyle('SECONDARY'),
    new MessageButton()
      .setCustomId('by_status')
      .setEmoji(emojis.bot?.status || '📊')
      .setLabel(await t('btn_status'))
      .setStyle('PRIMARY'),
    new MessageButton()
      .setCustomId('by_guilds')
      .setEmoji(emojis.bot?.sunucu || '🌐')
      .setLabel(await t('btn_guilds'))
      .setStyle('PRIMARY'),
  );

  const menuMsg = await message.channel.send({
    embeds: [await buildMainEmbed(deleteAt)],
    components: [row],
  });

  const timer = makeTimer(DELETE_DELAY, menuMsg, message);

  const collector = menuMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === message.author.id,
    time: 5 * 60_000,
  });

  collector.on('collect', async (interaction) => {
    // ── Restart ──────────────────────────────────────────────────────────────
    if (interaction.customId === 'by_restart') {
      timer.cancel();
      collector.stop('used');
      await interaction.deferUpdate().catch(() => {});
      await menuMsg.delete().catch(() => {});
      await message.delete().catch(() => {});
      await doRestart(client, message, t);
      return;
    }

    // ── Shutdown ─────────────────────────────────────────────────────────────
    if (interaction.customId === 'by_shutdown') {
      if (!isOwner(client, message.author.id)) {
        timer.reset(DELETE_DELAY);
        const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
        await interaction.update({
          embeds: [
            await errEmbed(
              client,
              await t('shutdown_owner_only'),
              da,
              t,
            ),
          ],
          components: [],
        });
        return;
      }
      timer.cancel();
      collector.stop('used');
      await interaction.deferUpdate().catch(() => {});
      await menuMsg.delete().catch(() => {});
      await doShutdown(client, message);
      return;
    }

    // ── Bakım ─────────────────────────────────────────────────────────────────
    if (interaction.customId === 'by_bakim') {
      collector.stop('used');
      await handleBakimFlow(client, interaction, menuMsg, message, timer, t);
      return;
    }

    // ── Status ────────────────────────────────────────────────────────────────
    if (interaction.customId === 'by_status') {
      timer.reset(DELETE_DELAY);
      const da = Math.floor((Date.now() + DELETE_DELAY) / 1000);
      const loopActive = !!client.customStatusLoop;

      const statusRow = new MessageActionRow().addComponents(
        new MessageButton()
          .setCustomId('st_toggle')
          .setEmoji(emojis.bot?.toggle || '🔄')
          .setLabel(await t('btn_toggle'))
          .setStyle('PRIMARY'),
        new MessageButton()
          .setCustomId('st_loop')
          .setEmoji(emojis.bot?.loop || '🔁')
          .setLabel(await t('btn_loop'))
          .setStyle('SUCCESS'),
        new MessageButton()
          .setCustomId('st_status')
          .setEmoji(emojis.bot?.durum || '📊')
          .setLabel(await t('btn_state'))
          .setStyle('SECONDARY'),
      );

      const statusEmbed = new MessageEmbed()
        .setTitle(await t('status_mgmt_title'))
        .setColor('#5865f2')
        .setDescription(
          await descWithTimer(
            await t('status_mgmt_desc', {
              loop: loopActive
                ? await t('loop_active')
                : await t('loop_stopped'),
            }),
            da,
            t,
          ),
        );

      await interaction.update({
        embeds: [statusEmbed],
        components: [statusRow],
      });

      let stI;
      try {
        stI = await menuMsg.awaitMessageComponent({
          filter: (i) =>
            i.user.id === message.author.id &&
            ['st_toggle', 'st_loop', 'st_status'].includes(i.customId),
          componentType: 'BUTTON',
          time: DELETE_DELAY,
        });
      } catch {
        timer.cancel();
        menuMsg.delete().catch(() => {});
        message.delete().catch(() => {});
        return;
      }

      if (stI.customId === 'st_toggle') {
        await handleToggleFlow(client, stI, menuMsg, message, timer);
        collector.stop('used');
      } else if (stI.customId === 'st_loop') {
        await handleLoopFlow(client, stI, menuMsg, message, timer);
        collector.stop('used');
      } else if (stI.customId === 'st_status') {
        await handleStatusFlow(client, stI, menuMsg, message, timer);
        collector.stop('used');
      }
      return;
    }

    // ── Sunucular ─────────────────────────────────────────────────────────────
    if (interaction.customId === 'by_guilds') {
      collector.stop('used');
      await handleGuildsFlow(client, interaction, menuMsg, message, timer);
      return;
    }
  });

  collector.on('end', (_, reason) => {
    if (reason === 'time') {
      timer.cancel();
      menuMsg.delete().catch(() => {});
      message.delete().catch(() => {});
    }
  });
}

// ─── EXPORTS ──────────────────────────────────────────────────────────────────
exports.help = {
  name: 'botmanagement',
  aliases: ['bm'],
  usage: 'botmanagement [r|s|maintenance]',
  description: 'Bot administration and management panel.',
  category: 'Bot',
  cooldown: 5,
  admin: true,
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = makeT(userId);

  if (!isAdmin(client, userId)) {
    const e = await message.reply(
      `${ERR} | ${await t('error_no_access')}`,
    );
    makeTimer(5000, e, message);
    return;
  }

  const sub = args[0]?.toLowerCase();

  if (sub === 'restart' || sub === 'r') {
    try {
      await message.delete().catch(() => {});
      await doRestart(client, message, t);
    } catch (err) {
      console.error('botmanagement restart hata:', err);
      const da = Math.floor(Date.now() / 1000) + 8;
      const e = await message.channel.send({
        embeds: [
          await errEmbed(client, await t('error_restart_failed'), da, t),
        ],
      });
      makeTimer(8000, e);
    }
    return;
  }

  if (sub === 'shutdown' || sub === 's') {
    if (!isOwner(client, userId)) {
      const da = Math.floor(Date.now() / 1000) + 5;
      const e = await message.reply({
        embeds: [
          await errEmbed(client, await t('shutdown_owner_only'), da, t),
        ],
      });
      makeTimer(5000, e, message);
      return;
    }
    await doShutdown(client, message);
    return;
  }

  if (sub === 'maintenance') {
    const db = client.db;
    const prefix =
      (await db.get(`prefix_${message.guild.id}`)) ||
      client.config?.prefix ||
      '!';
    const kategori = args[1]?.toLowerCase();
    const islem = args[2]?.toLowerCase();
    const da20 = () => Math.floor((Date.now() + 20000) / 1000);
    const da10 = () => Math.floor((Date.now() + 10000) / 1000);

    if (!kategori) {
      const e = await message.channel.send(
        `${ERR} | ${await t('usage_bakim', { prefix })}`,
      );
      makeTimer(10000, e, message);
      return;
    }
    if (kategori === 'status') {
      const aiK2 = Boolean(await db.get('bakim_aiKapali'));
      const botK2 = Boolean(await db.get('bakim_botKapali'));
      const kap2 = await getKapaliKomutlar(db);
      const da = da20();
      const closedShort = await t('status_closed_short');
      const openShort = await t('status_open_short');
      const e = await message.channel.send({
        embeds: [
          new MessageEmbed()
            .setTitle(await t('cli_maint_status_title'))
            .setColor(botK2 || aiK2 ? '#e67e22' : '#2ecc71')
            .addField(
              await t('cli_field_bot'),
              botK2 ? closedShort : openShort,
              true,
            )
            .addField(
              await t('cli_field_ai'),
              aiK2 ? closedShort : openShort,
              true,
            )
            .addField(
              await t('cli_field_closed_cmds'),
              kap2.length
                ? kap2.map((c) => `\`${c}\``).join(', ')
                : await t('none_plain'),
            )
            .setFooter(await footerWithTimer(client, da, t)),
        ],
      });
      makeTimer(20000, e, message);
      return;
    }
    if (kategori === 'ai') {
      if (!['enable', 'disable', 'open', 'close'].includes(islem)) {
        const da = da10();
        const e = await message.channel.send({
          embeds: [await errEmbed(client, await t('usage_ai'), da, t)],
        });
        makeTimer(10000, e, message);
        return;
      }
      const closing = ['disable', 'close'].includes(islem);
      if (closing) await db.set('bakim_aiKapali', true);
      else await db.delete('bakim_aiKapali');
      const da = da10();
      const e = await message.channel.send({
        embeds: [
          await successEmbed(
            client,
            closing ? await t('ai_closed_cli') : await t('ai_opened_cli'),
            da,
            t,
            closing ? '#e74c3c' : '#2ecc71',
          ),
        ],
      });
      makeTimer(10000, e, message);
      return;
    }
    if (kategori === 'bot') {
      if (!['enable', 'disable', 'open', 'close'].includes(islem)) {
        const da = da10();
        const e = await message.channel.send({
          embeds: [await errEmbed(client, await t('usage_bot'), da, t)],
        });
        makeTimer(10000, e, message);
        return;
      }
      const closing = ['disable', 'close'].includes(islem);
      if (closing) await db.set('bakim_botKapali', true);
      else await db.delete('bakim_botKapali');
      const da = da10();
      const e = await message.channel.send({
        embeds: [
          await successEmbed(
            client,
            closing ? await t('bot_closed_cli') : await t('bot_opened_cli'),
            da,
            t,
            closing ? '#e74c3c' : '#2ecc71',
          ),
        ],
      });
      makeTimer(10000, e, message);
      return;
    }
    if (kategori === 'command' || kategori === 'cmd') {
      const op = args[2]?.toLowerCase();
      const ad = args[3]?.toLowerCase();
      if (op === 'list') {
        const kap = await getKapaliKomutlar(db);
        const da = da20();
        const e = await message.channel.send({
          embeds: [
            new MessageEmbed()
              .setTitle(await t('closed_cmds_title'))
              .setDescription(
                kap.length
                  ? kap.map((c) => `• \`${c}\``).join('\n')
                  : await t('none_plain'),
              )
              .setColor('#e74c3c')
              .setFooter(await footerWithTimer(client, da, t)),
          ],
        });
        makeTimer(20000, e, message);
        return;
      }
      if (!['enable', 'disable', 'open', 'close'].includes(op) || !ad) {
        const da = da10();
        const e = await message.channel.send({
          embeds: [await errEmbed(client, await t('usage_cmd'), da, t)],
        });
        makeTimer(10000, e, message);
        return;
      }
      if (['disable', 'close'].includes(op)) {
        const r = await komutEkle(client, db, ad, t);
        const da = da10();
        const e = await message.channel.send({
          embeds: [
            r.ok
              ? await successEmbed(
                  client,
                  await t('cmd_closed_cli', { name: r.name }),
                  da,
                  t,
                  '#e74c3c',
                )
              : await errEmbed(client, r.reason, da, t),
          ],
        });
        makeTimer(10000, e, message);
        return;
      }
      await komutSil(db, ad);
      const da = da10();
      const e = await message.channel.send({
        embeds: [
          await successEmbed(
            client,
            await t('cmd_opened_cli', { name: ad }),
            da,
            t,
            '#2ecc71',
          ),
        ],
      });
      makeTimer(10000, e, message);
      return;
    }
    const da = da10();
    const e = await message.channel.send({
      embeds: [await errEmbed(client, await t('invalid_category'), da, t)],
    });
    makeTimer(10000, e, message);
    return;
  }

  await showMenu(client, message, t);
};
