const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'channel',
  usage:
    'channel <add|remove|list|manage|lock|slowmode|hide|show> #channel <view,noview,send,nosend,manage,nomange> @role/role',
  description: 'Channel management commands',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_CHANNELS'],
};

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) =>
    await getLang(userId, 'channel', key, placeholders);

  const sub = args[0]?.toLowerCase();

  const resolveChannel = (arg) =>
    message.mentions.channels.first() ||
    message.guild.channels.cache.get(arg) ||
    message.guild.channels.cache.find((c) => c.name === arg);

  // ── add ──────────────────────────────────────────────────────────────────
  if (sub === 'add') {
    const names = args.slice(1);
    if (!names.length) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_names')}`,
        8000,
      );
      return;
    }

    const created = [],
      failed = [];
    for (const isim of names) {
      try {
        const kanal = await message.guild.channels.create(isim, {
          type: 'GUILD_TEXT',
        });
        created.push(kanal.name);
      } catch {
        failed.push(isim);
      }
    }

    if (created.length)
      message.channel.send({
        embeds: [
          new MessageEmbed()
            .setDescription(
              `${emojis.bot.succes} | ${await t('success_created', { channels: created.join(', ') })}`,
            )
            .setColor('#7D3C98')
            .setTimestamp(),
        ],
      });
    if (failed.length)
      message.channel.send(
        `${emojis.bot.error} | ${await t('error_failed_create', { channels: failed.join(', ') })}`,
      );
    return;
  }

  // ── remove ───────────────────────────────────────────────────────────────────
  if (sub === 'remove') {
    const targets = args.slice(1);
    if (!targets.length) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_targets')}`,
        8000,
      );
      return;
    }

    const deleted = [];
    for (const t of targets) {
      const kanal = resolveChannel(t);
      if (!kanal) {
        message.channel.send(
          `${emojis.bot.error} | ${await getLang(userId, 'channel', 'error_not_found', { channel: t })}`,
        );
        continue;
      }
      try {
        await kanal.delete();
        deleted.push(kanal.name);
      } catch {
        message.channel.send(
          `${emojis.bot.error} | ${await getLang(userId, 'channel', 'error_delete_failed', { channel: kanal.name })}`,
        );
      }
    }

    if (deleted.length)
      message.channel.send({
        embeds: [
          new MessageEmbed()
            .setDescription(
              `${emojis.bot.succes} | ${await getLang(userId, 'channel', 'success_deleted', { channels: deleted.join('`, `') })}`,
            )
            .setColor('#FF4C4C')
            .setTimestamp(),
        ],
      });
    return;
  }

  // ── list ─────────────────────────────────────────────────────────────────
  if (sub === 'list') {
    const visible = message.guild.channels.cache.filter((c) =>
      c.permissionsFor(message.member).has('VIEW_CHANNEL'),
    );
    if (!visible.size) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_visible')}`,
        8000,
      );
      return;
    }

    const cats = visible
      .filter((c) => c.type === 'GUILD_CATEGORY' || c.type === 4)
      .sort((a, b) => a.position - b.position);
    const uncat = visible
      .filter((c) => !c.parentId && c.type !== 'GUILD_CATEGORY' && c.type !== 4)
      .sort((a, b) => a.position - b.position);

    const lines = [];
    uncat.forEach((c) => lines.push(`${c.name} (\`${c.id}\`)`));
    cats.forEach((cat) => {
      const children = visible
        .filter((c) => c.parentId === cat.id)
        .sort((a, b) => a.position - b.position);
      if (children.size) {
        lines.push(`\n📁 **${cat.name.toUpperCase()}**`);
        children.forEach((c) => {
          const ic =
            c.type === 'GUILD_VOICE' || c.type === 2
              ? '🔊'
              : c.type === 'GUILD_ANNOUNCEMENT' || c.type === 5
                ? '📢'
                : '#';
          lines.push(`   ├── ${ic} ${c.name} (\`${c.id}\`)`);
        });
      }
    });

    const header = `${emojis.bot.succes} | ${await t('list_header', { user: message.member.displayName })}\n`;
    let cur = header;
    for (const l of lines) {
      if ((cur + '\n' + l).length > 2000) {
        await message.channel.send(cur);
        cur = l;
      } else cur += (cur === header ? '' : '\n') + l;
    }
    if (cur) await message.channel.send(cur);
    return;
  }

  // ── manage ─────────────────────────────────────────────────────────────────
  if (sub === 'manage') {
    const [, target, izin, ...roles] = args;
    const kanal = resolveChannel(target);
    if (!kanal) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_no_channel')}`,
        8000,
      );
      return;
    }

    // Girilen izni küçük harfe çevirip "no" ile başlayıp başlamadığını kontrol ediyoruz
    const izinVal = izin?.toLowerCase() || '';
    const isDeny = izinVal.startsWith('no');

    // Eğer "no" ile başlıyorsa (örn: noview), baştaki 2 harfi kesip temel izni (view) alıyoruz.
    const baseIzin = isDeny ? izinVal.slice(2) : izinVal;

    const permMap = {
      view: 'VIEW_CHANNEL',
      send: 'SEND_MESSAGES',
      manage: 'MANAGE_CHANNELS', // Not: 'MANAGE_CHANNEL' Djs v13 için 'MANAGE_CHANNELS' olarak güncellendi.
    };

    const perm = permMap[baseIzin];
    if (!perm) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_invalid_perm')}`,
        8000,
      );
      return;
    }

    const ok = [],
      fail = [];
    for (const r of roles) {
      const rol =
        message.mentions.roles.find((x) => x.id === r) ||
        message.guild.roles.cache.get(r) ||
        message.guild.roles.cache.find((x) => x.name === r);
      if (!rol) {
        fail.push(r);
        continue;
      }
      try {
        // İzin işlemi: isDeny true ise false (kapat), false ise true (aç) değerini alır.
        await kanal.permissionOverwrites.edit(rol, { [perm]: !isDeny });
        ok.push(rol.name);
      } catch {
        fail.push(rol.name);
      }
    }

    return message.channel.send({
      embeds: [
        new MessageEmbed()
          .setTitle(await t('manage_title', { channel: kanal.name }))
          .addField(
            `${emojis.bot.succes} ${await t('manage_success')}`,
            ok.length ? ok.join(', ') : await t('manage_none'),
          )
          .addField(
            `${emojis.bot.error} ${await t('manage_failed')}`,
            fail.length ? fail.join(', ') : await t('manage_none'),
          )
          .setColor(ok.length ? '#57F287' : '#ED4245')
          .setTimestamp(),
      ],
    });
  }

  // ── lock ─────────────────────────────────────────────────────────────────
  if (sub === 'lock') {
    const action = args[1]?.toLowerCase();
    if (!['lock', 'unlock'].includes(action)) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_invalid_lock')}`,
        8000,
      );
      return;
    }

    const channels =
      message.mentions.channels.size > 0
        ? message.mentions.channels
        : new Map([[message.channel.id, message.channel]]);

    const nonAdminRoles = message.guild.roles.cache.filter(
      (r) => !r.permissions.has('ADMINISTRATOR'),
    );

    const isLocking = action === 'lock';

    for (const [, ch] of channels) {
      for (const [, rol] of nonAdminRoles) {
        await ch.permissionOverwrites.edit(rol, {
          SEND_MESSAGES: isLocking ? false : null,
        });
      }
      ch.send(
        isLocking
          ? `${emojis.bot.succes} | ${await t('success_locked')}`
          : `${emojis.bot.succes} | ${await t('success_unlocked')}`,
      );
    }
    return;
  }

  // ── slowmode ─────────────────────────────────────────────────────────────────
  if (sub === 'slowmode') {
    const time = parseInt(args[1]);
    if (isNaN(time) || time < 0 || time > 21600) {
      await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_invalid_slowmode')}`,
        8000,
      );
      return;
    }

    await message.channel.setRateLimitPerUser(time);
    return message.channel.send(
      time === 0
        ? `${emojis.bot.succes} | ${await t('success_slowmode_off')}`
        : `${emojis.bot.succes} | ${await t('success_slowmode_set', { time })}`,
    );
  }

  // ── hide ─────────────────────────────────────────────────────────────────
  if (sub === 'hide') {
    await message.channel.permissionOverwrites.edit(
      message.guild.roles.everyone,
      { VIEW_CHANNEL: false },
    );
    return message.channel.send(
      `${emojis.bot.succes} | ${await t('success_hidden')}`,
    );
  }

  // ── show ────────────────────────────────────────────────────────────────────
  if (sub === 'show') {
    await message.channel.permissionOverwrites.edit(
      message.guild.roles.everyone,
      { VIEW_CHANNEL: true },
    );
    return message.channel.send(
      `${emojis.bot.succes} | ${await t('success_visible')}`,
    );
  }

  await errorReply(
    message,
    `${emojis.bot.error} | ${await t('error_invalid_subcommand')}`,
    8000,
  );
};
