const { MessageEmbed, MessageAttachment } = require('discord.js');
const { errorReply, errorSend } = require('../utils/helpers/errorReply.js');
const { getLang } = require('../utils/helpers/languageHelper.js');
const { Jimp } = require('jimp');
const Canvas = require('../utils/graphics/jimpCanvas.js');
const fetch = require('node-fetch');
const superagent = require('superagent');
const emojis = require('../emoji.json');
exports.help = {
  name: 'effect',
  usage: 'effect <avatar|blur|drake|captcha|changemymind|facepalm|eject|minecraft|skin|pat>',
  description: 'Fun visual effects',
  category: 'Fun',
  cooldown: 5,
};

const resolveMember = (message, args) =>
  message.mentions.members.first() ||
  message.guild.members.cache.get(args[0]) ||
  message.guild.members.cache.find(
    (m) => m.user.username.toLowerCase() === args.join(' ').toLowerCase()
  ) ||
  message.guild.members.cache.find(
    (m) => m.displayName.toLowerCase() === args.join(' ').toLowerCase()
  ) ||
  message.member;

exports.execute = async (client, message, args) => {
  const userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'effect', key, placeholders);

  const sub = args[0]?.toLowerCase();
  const rest = args.slice(1);

  // ── avatar füzyon ──────────────────────────────────────────────────────────
  if (sub === 'avatar') {
    if (!message.guild.me.permissions.has('ATTACH_FILES'))
      return message.reply(`${emojis.bot.error} | ${await t('error_no_permission')}`);

    const m1 = message.mentions.members.first();
    const m2 = [...message.mentions.members.values()][1] ||
      message.guild.members.cache.get(rest[1]);

    if (!m1 || !m2)
      return message.reply(`${emojis.bot.error} | ${await t('error_mention_two')}`);

    try {
      const canvas = Canvas.createCanvas(512, 512);
      const ctx = canvas.getContext('2d');
      const av1 = await Canvas.loadImage(m1.user.displayAvatarURL({ format: 'png', size: 512 }));
      const av2 = await Canvas.loadImage(m2.user.displayAvatarURL({ format: 'png', size: 512 }));
      await ctx.drawImage(av1, 0, 0, 512, 512);
      ctx.globalAlpha = 0.5;
      await ctx.drawImage(av2, 0, 0, 512, 512);
      ctx.globalAlpha = 1;
      const att = new MessageAttachment(await canvas.toBuffer(), 'avatarfusion.png');
      return message.channel.send({
        content: `${emojis.bot.succes} | ${await t('success_avatar_fusion', { user1: m1.user.username, user2: m2.user.username })}`,
        files: [att],
      });
    } catch (e) {
      console.error('efekt avatar hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_avatar_merge')}`);
    }
  }

  // ── bulanık ────────────────────────────────────────────────────────────────
  if (sub === 'blur'){
    try {
      const member = resolveMember(message, rest);
      const avatar = await Jimp.read(member.user.displayAvatarURL({ format: 'png', size: 512 }));
      await avatar.resize({ w: 512, h: 512 });
      await avatar.blur(5);
      const img = await avatar.getBuffer('image/png');
      return message.channel.send({
        content: `${emojis.bot.succes} | ${await t('success_blur')}`,
        files: [new MessageAttachment(img, 'blur.png')],
      });
    } catch (e) {
      console.error('efekt bulanık hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_blur')}`);
    }
  }

  // ── drake ──────────────────────────────────────────────────────────────────
  if (sub === 'drake') {
    const split = rest.join(' ').split(',');
    if (!split[0]?.trim() || !split[1]?.trim())
      return message.reply(`${emojis.bot.error} | ${await t('error_drake_format')}`);

    try {
      const res = await fetch(
        `https://frenchnoodles.xyz/api/endpoints/drake/?text1=${encodeURIComponent(split[0].trim())}&text2=${encodeURIComponent(split[1].trim())}`
      );
      const img = await res.buffer();
      return message.channel.send({
        content: `${emojis.bot.succes} | ${await t('success_drake')}`,
        files: [new MessageAttachment(img, 'drake.png')],
      });
    } catch (e) {
      console.error('efekt drake hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_drake')}`);
    }
  }

  // ── captcha ────────────────────────────────────────────────────────────────
  if (sub === 'captcha') {
    const member = resolveMember(message, rest);
    const waitMsg = await message.channel.send(`${await t('preparing_captcha')}`);
    try {
      const apiUrl = `https://nekobot.xyz/api/imagegen?type=captcha&username=${encodeURIComponent(member.user.username)}&url=${member.user.displayAvatarURL({ format: 'png', size: 512 })}`;
      const response = await fetch(apiUrl);
      const data = await response.json();
      if (!data.message) return waitMsg.edit(`${emojis.bot.error} | ${await t('error_captcha')}`);
      const att = new MessageAttachment(data.message, 'captcha.png');
      await message.channel.send({ content: `${emojis.bot.succes} | ${await t('success_captcha')}`, files: [att] });
      waitMsg.delete().catch(() => {});
    } catch (e) {
      console.error('efekt captcha hata:', e);
      waitMsg.edit(`${emojis.bot.error} | ${await t('error_captcha')}`);
    }
    return;
  }

  // ── changemymind ───────────────────────────────────────────────────────────
  if (sub === 'changemymind' || sub === 'cmm') {
    if (!rest.length)
      return message.reply(`${emojis.bot.error} | ${await t('error_no_text')}`);

    const text = encodeURIComponent(rest.join(' '));
    const embed = new MessageEmbed()
      .setTitle('🪧 Change My Mind!')
      .setImage(`https://vacefron.nl/api/changemymind?text=${text}`)
      .setColor('RANDOM')
      .setFooter({ text: `${message.member.displayName}`, iconURL: message.author.displayAvatarURL({ dynamic: true }) });
    return message.channel.send({ content: `${emojis.bot.succes} | ${await t('success_ready')}`, embeds: [embed] });
  }

  // ── facepalm ────────────────────────────────────────────────────────────────
  if (sub === 'facepalm') {
    const member = resolveMember(message, rest);
    const m = await message.channel.send(`${await t('preparing_facepalm')}`);
    try {
      const canvas = Canvas.createCanvas(632, 357);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, 632, 357);
      const av = await Canvas.loadImage(member.user.displayAvatarURL({ format: 'png', size: 512 }));
      await ctx.drawImage(av, 199, 112, 235, 235);
      const layer = await Canvas.loadImage('https://raw.githubusercontent.com/Androz2091/AtlantaBot/master/assets/img/facepalm.png');
      await ctx.drawImage(layer, 0, 0, 632, 357);
      const att = new MessageAttachment(await canvas.toBuffer(), 'facepalm.png');
      await m.delete();
      return message.channel.send({ content: `${emojis.bot.succes} | ${await t('success_facepalm')}`, files: [att] });
    } catch (e) {
      console.error('efekt facepalm hata:', e);
      return message.channel.send(`${emojis.bot.error} | ${await t('error_facepalm')}`);
    }
  }

  // ── eject ────────────────────────────────────────────────────────────────
  if (sub === 'eject') {
    try {
      const member = rest.length > 0 ? resolveMember(message, rest) : message.member;
      const isImpostor = Math.random() < 0.5;
      const colors = ['black','blue','brown','cyan','darkgreen','lime','orange','pink','purple','red','white','yellow'];
      const color = colors[Math.floor(Math.random() * colors.length)];
      const apiUrl = `https://vacefron.nl/api/ejected?name=${encodeURIComponent(member.user.username)}&impostor=${isImpostor}&crewmate=${color}`;
      const res = await fetch(apiUrl);
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      const embed = new MessageEmbed()
        .setTitle(`${emojis.bot.succes} ${await t('success_eject', { user: member.displayName })}`)
        .setDescription(isImpostor ? await t('eject_impostor', { user: member.displayName }) : await t('eject_not_impostor', { user: member.displayName }))
        .setImage(res.url)
        .setColor('RANDOM');
      return message.channel.send({ embeds: [embed] });
    } catch (e) {
      console.error('efekt eject hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_eject')}`);
    }
  }

  // ── minecraft ──────────────────────────────────────────────────────────────
  if (sub === 'minecraft' || sub === 'mc') {
    const text = rest.join(' ').trim();
    if (!text)
      return message.reply(`${emojis.bot.error} | ${await t('error_mc_format')}`);
    try {
      const icon = Math.floor(Math.random() * 45) + 1;
      const res = await fetch(`https://api.alexflipnote.dev/achievement?text=${encodeURIComponent(text)}&icon=${icon}`);
      if (!res.ok) throw new Error(`API Hatası: ${res.status}`);
      const imgBuffer = await res.buffer();
      const att = new MessageAttachment(imgBuffer, 'achievement.png');
      const embed = new MessageEmbed()
        .setTitle(`${emojis.bot.succes} ${await t('success_mc')}`)
        .setImage('attachment://achievement.png')
        .setColor('RANDOM')
        .setFooter({ text: 'Minecraft Achievement' });
      return message.channel.send({ embeds: [embed], files: [att] });
    } catch (e) {
      console.error('efekt minecraft hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_mc')}`);
    }
  }

  // ── skin ──────────────────────────────────────────────────────────────────
  if (sub === 'skin') {
    const name = rest.join(' ');
    if (!name)
      return message.reply(`${emojis.bot.error} | ${await t('error_skin_name')}`);
    try {
      const skinUrl = `https://minotar.net/armor/body/${name}/700.png`;
      const resp = await fetch(skinUrl, { method: 'HEAD' });
      if (!resp.ok) throw new Error('Skin not found');
      const embed = new MessageEmbed()
        .setColor('#0099ff')
        .setTitle(`${await t('success_skin', { name })}`)
        .setImage(skinUrl)
        .setFooter({ text: 'Minecraft Skin' });
      return message.channel.send({ embeds: [embed] });
    } catch (e) {
      console.error('efekt skin hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_skin_notfound')}`);
    }
  }

  // ── pat ────────────────────────────────────────────────────────────────────
  if (sub === 'pat') {
    const member = resolveMember(message, rest);
    try {
      const { body } = await superagent.get('https://nekos.life/api/v2/img/pat');
      const embed = new MessageEmbed()
        .setColor('YELLOW')
        .setTitle(`${emojis.bot.succes} | ${await t('success_pat')}`)
        .setDescription(await t('success_pat_desc', { author: message.member.displayName, target: member.toString() }))
        .setImage(body.url)
        .setTimestamp();
      return message.channel.send({ embeds: [embed] });
    } catch (e) {
      console.error('efekt pat hata:', e);
      return message.reply(`${emojis.bot.error} | ${await t('error_pat')}`);
    }
  }

  // ── yardım ─────────────────────────────────────────────────────────────────
  return message.reply(
    `${emojis.bot.error} | ${await t('error_invalid_sub')}`
  );
};

