const { MessageEmbed } = require('discord.js');
const emojis = require('../../../emoji.json');
const botConfig = require('../../../botConfig.js');
const { levenshtein, chooseEmoji } = require('./helpers');
const { getEventLang } = require('../eventLang');
const { getUserPrefs, canonicalName } = require('../../../utils/helpers/userPrefs');

const PROXY_USER_ID = '1527025839433187511';

module.exports = async (client, message, prefix) => {
  const db = client.db;
  const guildId = message.guild.id;
  const channelId = message.channel.id;
  const content = (message.content || '').trim();
  const ownerId = client.config && client.config.ownerId;
  const admins = (client.config && client.config.admins) || [];

  if (!content.startsWith(prefix)) return;

  if (
    message.author.id === PROXY_USER_ID &&
    message.reference &&
    message.reference.messageId
  ) {
    try {
      const repliesMessage = await message.channel.messages.fetch(
        message.reference.messageId,
      );
      if (repliesMessage && repliesMessage.author) {
        Object.defineProperty(message, 'author', {
          value: repliesMessage.author,
          configurable: true,
          writable: true,
        });

        if (repliesMessage.member) {
          Object.defineProperty(message, 'member', {
            value: repliesMessage.member,
            configurable: true,
            writable: true,
          });
        } else if (message.guild) {
          try {
            const member = await message.guild.members.fetch(
              repliesMessage.author.id,
            );
            if (member) {
              Object.defineProperty(message, 'member', {
                value: member,
                configurable: true,
                writable: true,
              });
            }
          } catch {}
        }
      }
    } catch (err) {
      console.error('Yanıtlanan mesaj çekilirken bir hata oluştu:', err);
    }
  }

  const userId = message.author.id;

  const parts = content.slice(prefix.length).trim().split(/\s+/);
  const cmdName = parts.shift().toLowerCase();

  const userPrefs = await getUserPrefs(db, userId).catch(() => ({
    prefix: null,
    disabled: [],
    renames: {},
  }));

  const candidates = [];
  client.commands.forEach((cmd, origName) => {
    candidates.push({
      entryName: origName,
      trigger: origName.toLowerCase(),
      cmd,
    });
    const aliases = cmd.help?.aliases || [];
    for (const a of aliases) {
      candidates.push({ entryName: origName, trigger: a.toLowerCase(), cmd });
    }
  });

  // Kullanıcı bazlı komut yeniden adlandırmaları
  for (const [canonical, trigger] of Object.entries(userPrefs.renames || {})) {
    const renamedCmd =
      client.commands.get(canonical) ||
      [...client.commands.values()].find(
        (c) => canonicalName(c) === canonical,
      );
    if (renamedCmd) {
      candidates.push({
        entryName: canonicalName(renamedCmd) || canonical,
        trigger: String(trigger).toLowerCase(),
        cmd: renamedCmd,
      });
    }
  }

  function userCanUse(cmd) {
    const help = cmd.help || {};
    const callerId = typeof userId !== 'undefined' ? userId : message.author.id;
    const botAdmins = Array.isArray(admins)
      ? admins
      : Array.isArray(botConfig?.admins)
        ? botConfig.admins
        : [];
    if (typeof ownerId !== 'undefined' && callerId === ownerId) return true;
    if (Array.isArray(botAdmins) && botAdmins.includes(callerId)) return true;
    if (help.permissions) {
      const perms = Array.isArray(help.permissions)
        ? help.permissions
        : [help.permissions];
      if (!message.guild || !message.member) return false;
      try {
        return message.member.permissions.has(perms);
      } catch {
        return false;
      }
    }
    if (help.admin) {
      return Array.isArray(botAdmins) && botAdmins.includes(callerId);
    }
    return true;
  }

  let command = null;
  let commandName = null;
  for (const c of candidates) {
    if (c.trigger === cmdName) {
      if (!userCanUse(c.cmd)) {
        command = null;
        commandName = null;
      } else {
        command = c.cmd;
        commandName = c.entryName;
      }
      break;
    }
  }

  if (!command) {
    const allNames = Array.from(
      new Set(
        candidates
          .filter((c) => userCanUse(c.cmd))
          .map((c) => c.entryName.toLowerCase()),
      ),
    );
    const sug = allNames
      .map((n) => ({ n, d: levenshtein(cmdName, n) }))
      .filter((x) => x.d <= 3)
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .map((x) => `\`${prefix}${x.n}\``);

    const titleText = await getEventLang(userId, 'cmd_not_found_title');
    const footerText = await getEventLang(userId, 'cmd_not_found_footer', {
      botName: global.botName || botConfig?.botname || 'Bot',
    });
    const descText = sug.length
      ? await getEventLang(userId, 'cmd_suggested', { cmdName, prefix, suggestions: sug.join('\n') })
      : await getEventLang(userId, 'cmd_not_found_desc', { cmdName, prefix });

    const embed = new MessageEmbed()
      .setTitle(`${emojis.bot.error} | ${titleText}`)
      .setColor('#FF5555')
      .setThumbnail(client.user.displayAvatarURL())
      .setFooter({ text: footerText })
      .setDescription(descText);

    const warnMsg = await message.channel
      .send({ embeds: [embed] })
      .catch(() => null);

    setTimeout(() => {
      try {
        if (warnMsg && warnMsg.delete) warnMsg.delete().catch(() => {});
      } catch {}
      try {
        if (message && message.delete) message.delete().catch(() => {});
      } catch {}
    }, 6000);
    return;
  }

  const isCommandDisabled = await db.get(`kapaliKomut_${cmdName}`);
  const isUserDisabled =
    commandName && userPrefs.disabled.includes(String(commandName).toLowerCase());
  if (isCommandDisabled || isUserDisabled) {
    const disText = await getEventLang(userId, 'cmd_disabled', { prefix, cmdName });
    const disMsg = await message.channel.send(
      `${emojis.bot.error} | ${disText}`,
    ).catch(() => null);
    setTimeout(() => {
      disMsg?.delete().catch(() => {});
      message?.delete().catch(() => {});
    }, 8000);
    return;
  }

  {
    const baseCmd = (
      command && command.help && command.help.name
        ? String(command.help.name)
        : String(cmdName)
    ).toLowerCase();
    const isPrivileged = admins.includes(userId) || userId === ownerId;
    if (!(baseCmd === 'kk' && isPrivileged)) {
      const cmdCategory =
        command && command.help && command.help.category
          ? String(command.help.category).toLowerCase()
          : '';

      const channelRuleKey = `kkRule_channel_${guildId}_${channelId}`;
      const guildRuleKey = `kkRule_guild_${guildId}`;
      const channelBehaviorKey = `kkBehavior_channel_${guildId}_${channelId}`;
      const guildBehaviorKey = `kkBehavior_guild_${guildId}`;

      let channelRule = await db.get(channelRuleKey);
      if (!channelRule) {
        channelRule = await db.get(`kkRule_${guildId}_${channelId}`);
      }
      const guildRule = await db.get(guildRuleKey);

      function ruleBlocks(rule) {
        if (!rule || typeof rule !== 'object') return false;
        const mode = String(rule.mode || '').toLowerCase();
        const list = Array.isArray(rule.commands)
          ? rule.commands.map((x) => String(x).toLowerCase())
          : [];
        const cats = Array.isArray(rule.categories)
          ? rule.categories.map((x) => String(x).toLowerCase())
          : [];

        if (mode === 'all') return true;
        if (mode === 'allow') return !list.includes(baseCmd);
        if (mode === 'block')
          return (
            list.includes(baseCmd) ||
            (!!cmdCategory && cats.includes(cmdCategory))
          );
        return false;
      }

      const hasChannelRule =
        channelRule &&
        typeof channelRule === 'object' &&
        (String(channelRule.mode || '').trim() ||
          (Array.isArray(channelRule.commands) &&
            channelRule.commands.length) ||
          (Array.isArray(channelRule.categories) &&
            channelRule.categories.length));
      const hasGuildRule =
        guildRule &&
        typeof guildRule === 'object' &&
        (String(guildRule.mode || '').trim() ||
          (Array.isArray(guildRule.commands) && guildRule.commands.length) ||
          (Array.isArray(guildRule.categories) && guildRule.categories.length));

      let blockedBy = null;
      let blockedRule = null;

      if (hasChannelRule) {
        if (ruleBlocks(channelRule)) {
          blockedBy = 'channel';
          blockedRule = channelRule;
        } else {
          blockedBy = null;
          blockedRule = null;
        }
      } else if (hasGuildRule && ruleBlocks(guildRule)) {
        blockedBy = 'guild';
        blockedRule = guildRule;
      }

      if (blockedBy) {
        const channelBehavior = await db.get(channelBehaviorKey);
        const guildBehavior = await db.get(guildBehaviorKey);
        const behavior =
          blockedBy === 'channel' && channelBehavior
            ? String(channelBehavior)
            : guildBehavior
              ? String(guildBehavior)
              : 'uyar';

        async function doWarn(text) {
          return message.reply(text).catch(() => null);
        }

        if (behavior === 'sil') {
          if (message.deletable) await message.delete().catch(() => {});
          return;
        }

        if (behavior === 'uyar_sonra_sil') {
          const warnText = await getEventLang(userId, 'cmd_blocked_channel');
          const warnMsg = await doWarn(
            `${emojis.bot.error} | ${warnText}`,
          );
          setTimeout(() => {
            warnMsg && warnMsg.delete && warnMsg.delete().catch(() => {});
            message.delete && message.delete().catch(() => {});
          }, 8000);
          return;
        }

        const mode = blockedRule
          ? String(blockedRule.mode || '').toLowerCase()
          : '';
        const list =
          blockedRule && Array.isArray(blockedRule.commands)
            ? blockedRule.commands.map((x) => String(x).toLowerCase())
            : [];
        let warnText;
        if (mode === 'allow' && list.length) {
          warnText = await getEventLang(userId, 'cmd_allowed_only', {
            list: list.map((x) => `\`${prefix}${x}\``).join(', '),
          });
        } else {
          warnText = await getEventLang(userId, 'cmd_blocked_channel');
        }

        const warnMsg = await doWarn(`${emojis.bot.error} | ${warnText}`);
        setTimeout(() => {
          if (warnMsg && typeof warnMsg.delete === 'function') warnMsg.delete().catch(() => {});
          if (message && typeof message.delete === 'function') message.delete().catch(() => {});
        }, 8000);
        return;
      }
    }
  }

  {
    if (!admins.includes(userId)) {
      const cdSec = command.cooldown || command.help?.cooldown || 5;
      const cdKey = `${commandName}Cooldown_${userId}`;
      const last = await db.get(cdKey);
      if (last && Date.now() - last < cdSec * 1000) {
        const remMs = cdSec * 1000 - (Date.now() - last);
        const timestamp = Math.floor((Date.now() + remMs) / 1000);
        if (!global.cooldownWarningLocks) {
          global.cooldownWarningLocks = new Map();
        }

        if (!global.cooldownWarningLocks.has(cdKey)) {
          global.cooldownWarningLocks.set(cdKey, true);
          const cdText = await getEventLang(userId, 'cooldown_warning', { timestamp });
          const remMsg = await message
            .reply(
              `${emojis.bot.error} | ${cdText}`,
            )
            .catch(() => {});

          setTimeout(() => {
            if (remMsg && remMsg.delete) remMsg.delete().catch(() => {});
            if (message && message.delete) message.delete().catch(() => {});
            global.cooldownWarningLocks.delete(cdKey);
          }, 8000);
        }
        return;
      }
      await db.set(cdKey, Date.now());
    }
  }

  if (!admins.includes(userId) && userId !== ownerId) {
    const botbans = (await db.get('botbans')) || [];
    if (botbans.includes(userId)) {
      const botBanText = await getEventLang(userId, 'bot_banned');
      const banMsg = await message
        .reply(
          `${emojis.bot.error} | ${botBanText}`,
        )
        .catch(() => {});
      setTimeout(() => {
        banMsg?.delete().catch(() => {});
        message?.delete().catch(() => {});
      }, 8000);
      return;
    }
  }

  if (!admins.includes(userId) && userId !== ownerId) {
    const userLoan = await db.get(`loan_${userId}`);
    if (userLoan && userLoan.amount > 0 && userLoan.time) {
      const loanTime = new Date(userLoan.time).getTime();
      const now = Date.now();
      const fiveDays = 5 * 24 * 60 * 60 * 1000;
      if (now - loanTime > fiveDays && commandName !== 'ödeme') {
        const loanText = await getEventLang(userId, 'unpaid_loan', {
          amount: userLoan.amount,
          emoji: chooseEmoji(userLoan.amount),
          prefix,
        });
        const loanMsg = await message
          .reply(
            `${emojis.bot.error} | ${loanText}`,
          )
          .catch(() => {});
        setTimeout(() => {
          loanMsg?.delete().catch(() => {});
          message?.delete().catch(() => {});
        }, 8000);
        return;
      }
    }
  }

  try {
    await command.execute(client, message, parts);
    try {
      await client.db
        .delete(`${message.author.id}_lastCommand`)
        .catch(() => {});
    } catch {}
  } catch (err) {
    console.error(err);
    try {
      const errText = await getEventLang(userId, 'cmd_error', {
        error: err.message || 'Unknown',
      });
      const errReply = await message
        .reply(
          `${emojis.bot.error} | ${errText}`,
        )
        .catch(() => {});
      setTimeout(() => {
        errReply?.delete().catch(() => {});
        message?.delete().catch(() => {});
      }, 8000);
    } catch {}
  }
};
