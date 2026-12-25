const { MessageEmbed, Permissions } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'role',
  usage: 'role <add|remove|delete|create|edit|list> [args]',
  description: 'Role management commands.',
  category: 'Moderation',
  cooldown: 5,
  permissions: ['MANAGE_ROLES'],
};


exports.execute = async (client, message, args) => {
  const sub = args[0]?.toLowerCase();
  const t = async (key, ph = {}) =>
    await getLang(message.author.id, 'role', key, ph);

  const resolveRole = (arg) =>
    message.mentions.roles.first() ||
    message.guild.roles.cache.get(arg) ||
    message.guild.roles.cache.find((r) => r.name === arg);

  const resolveRoles = (arr) =>
    arr
      .map((r) => resolveRole(r))
      .filter(Boolean)
      .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i);

  // ── add ──────────────────────────────────────────────────────────────────
  if (['add', 'give'].includes(sub)) {
    const member = message.mentions.members.first();
    if (!member)
      return message.reply(`${emojis.bot.error} | ${await t('err_mention_user')}`);

    const roles = resolveRoles(args.slice(2));
    if (!roles.length)
      return message.reply(`${emojis.bot.error} | ${await t('err_specify_roles_to_add')}`);

    const added = [];
    for (const rol of roles) {
      try {
        if (!member.roles.cache.has(rol.id)) {
          await member.roles.add(rol);
          added.push(rol.name);
        }
      } catch {}
    }

    if (!added.length)
      return message.channel.send(
        `${emojis.bot.error} | ${await t('err_no_role_to_add')}`
      );

    return message.channel.send({
      embeds: [
        new MessageEmbed()
          .setDescription(
            await t('ok_added', { user: member.user.tag, roles: added.join(', ') })
          )
          .setColor('#00FF00')
          .setTimestamp(),
      ],
    });
  }

  // ── take ────────────────────────────────────────────────────────────────────
  if (['take', 'remove'].includes(sub)) {
    const member = message.mentions.members.first();
    if (!member)
      return message.reply(`${emojis.bot.error} | ${await t('err_mention_user')}`);

    const roles = resolveRoles(args.slice(2));
    if (!roles.length)
      return message.reply(`${emojis.bot.error} | ${await t('err_specify_roles_to_remove')}`);

    const removed = [];
    const failed = [];
    for (const rol of roles) {
      try {
        if (member.roles.cache.has(rol.id)) {
          await member.roles.remove(rol);
          removed.push(rol.name);
        } else {
          failed.push(rol.name);
        }
      } catch {
        failed.push(rol.name);
      }
    }

    if (!removed.length)
      return message.channel.send(
        `${emojis.bot.error} | ${await t('err_no_role_to_remove')}`
      );

    return message.channel.send({
      embeds: [
        new MessageEmbed()
          .setDescription(
            await t('ok_removed', {
              user: member.user.tag,
              roles: removed.join(', '),
              failed: failed.length
                ? `\n${emojis.bot.error} ${await t('err_failed_remove', { roles: failed.join(', ') })}`
                : '',
            })
          )
          .setColor('#FF4444')
          .setTimestamp(),
      ],
    });
  }

  // ── delete ───────────────────────────────────────────────────────────────────
  if (['delete', 'sil'].includes(sub)) {
    const targets = args.slice(1);
    if (!targets.length)
      return message.reply(`${emojis.bot.error} | ${await t('err_specify_roles_to_delete')}`);

    const deleted = [];
    const failed = [];
    for (const t of targets) {
      const rol = resolveRole(t);
      if (!rol) { failed.push(t); continue; }
      try {
        await rol.delete();
        deleted.push(rol.name);
      } catch {
        failed.push(t);
      }
    }

    if (deleted.length)
      message.channel.send({
        embeds: [
          new MessageEmbed()
            .setDescription(await t('ok_deleted_embed', { roles: deleted.join(', ') }))
            .setColor('#FF5555')
            .setTimestamp(),
        ],
      });
    if (failed.length)
      message.channel.send(
        `${emojis.bot.error} | ${await t('err_delete_failed', { roles: failed.join(', ') })}`
      );
    return;
  }

  // ── create ───────────────────────────────────────────────────────────────
  if (['create'].includes(sub)) {
    const [, isim, renk = 'DEFAULT', izinler = ''] = args;
    if (!isim)
      return message.reply(`${emojis.bot.error} | ${await t('err_role_name')}`);

    try {
      const rol = await message.guild.roles.create({
        name: isim,
        color: renk,
        permissions: izinler.split(',').filter(Boolean),
      });
      return message.channel.send(
        await t('ok_created', { role: rol.toString(), color: renk })
      );
    } catch (e) {
      console.error('rol oluştur hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('err_create_failed')}`);
    }
  }

  // ── edit ───────────────────────────────────────────────────────────────
  if (['edit'].includes(sub)) {
    const [, target, renk = null, izinler = null] = args;
    const rol = resolveRole(target);
    if (!rol)
      return message.reply(`${emojis.bot.error} | ${await t('err_role_not_found')}`);

    const options = {};
    if (renk) options.color = renk;
    if (izinler) options.permissions = izinler.split(',').filter(Boolean);

    try {
      await rol.edit(options);
      return message.channel.send(
        await t('ok_edited', { role: rol.name })
      );
    } catch (e) {
      console.error('rol düzenle hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('err_edit_failed')}`);
    }
  }

  // ── list ─────────────────────────────────────────────────────────────────
  if (['list'].includes(sub)) {

    const member = args[1]
      ? message.mentions.members.first() || message.guild.members.cache.get(args[1])
      : message.member;

    if (!member)
      return message.reply(`${emojis.bot.error} | ${await t('err_user_not_found')}`);

    const roles = member.roles.cache
      .filter((r) => r.id !== message.guild.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => `<@&${r.id}>`);

    let rolList = roles.length ? roles.join(', ') : await t('no_roles');
    if (rolList.length > 1800)
      rolList = roles.slice(0, 50).join(', ') + await t('more_roles', { count: roles.length - 50 });
    if (rolList.length > 3500)
      rolList = rolList.slice(0, 3500) + '…';

    return message.channel.send({
      embeds: [
        new MessageEmbed()
          .setTitle(`${emojis.bot.succes} | ${await t('list_title', { user: member.user.tag })}`)
          .setDescription(rolList)
          .setColor('#00FF00')
          .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
          .setFooter({ text: `ID: ${member.id}` })
          .setTimestamp(),
      ],
    });
  }

  // ── yardım ────────────────────────────────────────────────────────────────
  return message.reply(
    await t('err_invalid_sub')
  );
};
