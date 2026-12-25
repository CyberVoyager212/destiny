const { QuickDB } = require('quick.db');
const { errorReply } = require('../utils/helpers/errorReply.js');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper.js');
const db = new QuickDB();
const { MessageEmbed } = require('discord.js');
const config = require('../botConfig.js');
const emojis = require('../emoji.json');

function parseOptions(str) {
  const opts = {
    mention: false,
    delete: false,
    dm: false,
    webhook: false,
    typing: false,
    ephemeral: false,
    ephemeralSec: 8,
  };
  if (!str) return opts;

  const parts = str
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const p of parts) {
    if (p.includes('=')) {
      const [k, vRaw] = p.split('=').map((s) => s.trim());
      if (!k) continue;
      const v = (vRaw || '').toLowerCase();
      if (k.toLowerCase() === 'ephemeralsec') {
        const num = Number(v);
        if (!isNaN(num) && num > 0) opts.ephemeralSec = Math.floor(num);
        continue;
      }
      opts[k] = v === '1' || v === 'true' || v === 'yes' || v === 'on';
    } else {
      const key = p.toLowerCase();
      if (key in opts) opts[key] = true;
    }
  }
  return opts;
}

exports.execute = async (client, message, args) => {
  const prefix = config.prefix;
  const t = async (key, ph = {}) =>
    await getLang(message.author.id, 'autoreply', key, ph);

  const sub = (args[0] || '').toLowerCase();
  const guildId = message.guild.id;

  if (sub === 'help') {
    const helpEmbed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('help_title')}`)
      .setColor('BLUE')
      .setDescription(await t('help_desc', { prefix }))
      .setFooter({ text: await t('help_footer') });

    return message.channel.send({ embeds: [helpEmbed] });
  }

  if (!sub) {
    return message.reply(
      await t('err_usage', {
        user: message.member.displayName,
        prefix,
      }),
    );
  }

  if (['add'].includes(sub)) {
    const input = args.slice(1).join(' ').split(';');
    if (input.length < 4) {
      return message.reply(
        await t('err_missing_params', {
          user: message.member.displayName,
          prefix,
        }),
      );
    }

    const trigger = input[0].trim();
    const response = input[1].trim();
    const embed = parseInt(input[2].trim()) === 1 ? 1 : 0;
    const exact = parseInt(input[3].trim()) === 1 ? 1 : 0;

    let title = null;
    let optionsStr = null;
    if (embed === 1) {
      title = input[4] ? input[4].trim() : null;
      optionsStr = input[5] ? input[5].trim() : null;
      if (!title) {
        return message.reply(
          await t('err_embed_title_required', {
            user: message.member.displayName,
          }),
        );
      }
    } else {
      optionsStr = input[4] ? input[4].trim() : null;
    }

    const options = parseOptions(optionsStr);

    const otoCevaplar = (await db.get(`otoCevap_${guildId}`)) || [];
    otoCevaplar.push({ trigger, response, embed, exact, title, options });
    await db.set(`otoCevap_${guildId}`, otoCevaplar);

    const info = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('added_title')}`)
      .addFields(
        { name: await t('f_trigger'), value: `\`${trigger}\``, inline: true },
        {
          name: await t('f_response'),
          value:
            response.length > 1024 ? response.slice(0, 1021) + '...' : response,
          inline: true,
        },
        { name: 'Embed', value: embed ? await t('yes') : await t('no'), inline: true },
        { name: await t('f_match'), value: exact ? await t('match_full') : await t('match_partial'), inline: true },
        {
          name: await t('f_options'),
          value:
            Object.entries(options)
              .map(([k, v]) => `${k}: ${v}`)
              .join('\n') || await t('opts_none'),
          inline: false,
        },
      )
      .setColor('GREEN');

    return message.reply({ embeds: [info] });
  }

  if (['delete', 'remove'].includes(sub)) {
    const trigger = args.slice(1).join(' ').trim();
    if (!trigger) {
      return message.reply(
        await t('del_err_missing', { user: message.member.displayName }),
      );
    }

    let otoCevaplar = (await db.get(`otoCevap_${guildId}`)) || [];
    const before = otoCevaplar.length;
    otoCevaplar = otoCevaplar.filter((c) => c.trigger !== trigger);

    if (otoCevaplar.length === before) {
      return message.reply(
        await t('del_err_not_found', { user: message.member.displayName }),
      );
    }
    await db.set(`otoCevap_${guildId}`, otoCevaplar);

    const delEmbed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('del_title')}`)
      .setDescription(await t('del_desc', { trigger }))
      .setColor('RED');

    return message.reply({ embeds: [delEmbed] });
  }

  if (['list'].includes(sub)) {
    const otoCevaplar = (await db.get(`otoCevap_${guildId}`)) || [];
    if (!otoCevaplar.length) {
      return message.reply(
        await t('list_empty', { user: message.member.displayName }),
      );
    }

    const yesT = await t('yes');
    const noT = await t('no');
    const fullT = await t('match_full');
    const partT = await t('match_partial');
    const optsNoneT = await t('opts_none');
    const lRespT = await t('l_response');
    const lMatchT = await t('l_match');
    const lTitleT = await t('l_title_field');
    const fOptsT = await t('f_options');

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.succes} ${await t('list_title')}`)
      .setColor('BLUE')
      .setDescription(
        (() => {
          let desc = otoCevaplar
            .slice(0, 30)
            .map((c, i) => {
            const opts = c.options
              ? Object.entries(c.options)
                  .map(([k, v]) => `${k}:${v}`)
                  .join(', ')
              : optsNoneT;
            return (
              `**${i + 1}.** \`${c.trigger}\`\n` +
              `↳ **${lRespT}:** ${c.response}\n` +
              `↳ **Embed:** ${c.embed ? yesT : noT} | **${lMatchT}:** ${c.exact ? fullT : partT}${c.embed ? ` | **${lTitleT}:** ${c.title}` : ''}\n` +
              `↳ **${fOptsT}:** ${opts}`
            );
          })
          .join('\n\n');
          if (desc.length > 4000) desc = desc.slice(0, 4000) + '…';
          return desc;
        })(),
      );

    return message.channel.send({ embeds: [embed] });
  }

  return message.reply(
    await t('err_invalid_sub', {
      user: message.member.displayName,
      prefix,
    }),
  );
};

exports.help = {
  name: 'autoreply',
  usage: 'autoreply <add|delete|list|help> <...>',
  description: 'Auto reply system management.',
  category: 'System',
  cooldown: 5,
  permissions: ['MANAGE_MESSAGES'],
};
