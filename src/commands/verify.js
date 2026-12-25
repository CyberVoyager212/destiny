const { MessageAttachment } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const { generateCaptcha, generateCaptchaImage } = require('../utils/graphics/captcha');
const emojis = require('../emoji.json');

module.exports = {
  help: {
    name: 'verify',
    usage: 'verify [setup <@role1,@role2,...> <#channel> [@customRole]|delete|help]',
    description: 'User verification with captcha. Admin can configure with setup/delete commands.',
    category: 'Moderation',
    cooldown: 5,
  },

  async execute(client, message, args) {
    const userId = message.author.id;
    const t = async (key, placeholders = {}) => await getLang(userId, 'verify', key, placeholders);

    try {
      const { guild, member, channel } = message;
      const sub = args[0]?.toLowerCase();

      if (['setup'].includes(sub)) {
        if (!member.permissions.has('ADMINISTRATOR'))
          return await errorReply(
            message,
            `${emojis.bot.error} | ${await t('error_no_permission', { user: message.member.displayName })}`,
            8000
          );

        const action = args[1]?.toLowerCase();

        if (['yap', 'setup'].includes(action)) {
          if (args[2] === 'help') {
            return message.channel.send(
              `${emojis.bot.succes} | ${await t('help_setup')}`
            );
          }

          const targetChannel = message.mentions.channels.first();
          if (!targetChannel) {
            return await errorReply(
              message,
              `${emojis.bot.error} | ${await t('error_no_channel', { user: message.member.displayName })}`,
              8000
            );
          }

          const mentionedRoles = [...message.mentions.roles.values()].filter(
            (r) => r.id !== targetChannel.id
          );

          if (!mentionedRoles.length) {
            return await errorReply(
              message,
              `${emojis.bot.error} | ${await t('error_no_roles', { user: message.member.displayName })}`,
              8000
            );
          }

          const customRole = mentionedRoles.shift();
          const roleIDs = mentionedRoles.map((r) => r.id);
          const customRoleID = customRole ? customRole.id : null;

          if (!roleIDs.length) {
            return await errorReply(
              message,
              `${emojis.bot.error} | ${await t('error_no_verification_roles', { user: message.member.displayName })}`,
              8000
            );
          }

          await client.db.set(`verify_${guild.id}`, {
            roleIDs,
            channelID: targetChannel.id,
            customRoleID,
          });

          const rolesList = roleIDs.map((id) => `<@&${id}>`).join(', ');
          const customText = customRoleID
            ? await t('custom_role_text', { customRole: customRoleID })
            : '';

          return message.channel.send(
            `${emojis.bot.succes} | ${await t('success_settings_saved', {
              roles: rolesList,
              channel: targetChannel.id,
              custom: customText
            })}`
          );
        }

        if (['delete'].includes(action)) {
          const exists = await client.db.get(`verify_${guild.id}`);
          if (!exists) {
            return await errorReply(
              message,
              `${emojis.bot.error} | ${await t('error_no_settings', { user: message.member.displayName })}`,
              8000
            );
          }
          await client.db.delete(`verify_${guild.id}`);
          return message.channel.send(
            `${emojis.bot.succes} | ${await t('success_settings_deleted')}`
          );
        }

        return await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_invalid_subcommand')}`,
          8000
        );
      }

      if (sub === 'help') {
        return message.channel.send(
          `${emojis.bot.succes} | ${await t('help_title')}\n` +
            `${await t('help_admin')}\n` +
            `${await t('help_delete')}\n` +
            `${await t('help_verify')}`
        );
      }

      const config = await client.db.get(`verify_${guild.id}`);
      if (!config)
        return await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_not_configured', { user: message.member.displayName })}`,
          8000
        );

      const { roleIDs, channelID, customRoleID } = config;

      if (channel.id !== channelID) {
        return await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_wrong_channel', { channel: channelID })}`,
          8000
        );
      }

      if (roleIDs.some((r) => member.roles.cache.has(r))) {
        return await errorReply(
          message,
          `${emojis.bot.error} | ${await t('error_already_verified', { user: message.member.displayName })}`,
          8000
        );
      }

      const captcha = generateCaptcha();
      const captchaImage = await generateCaptchaImage(captcha); 
      const attachment = new MessageAttachment(captchaImage, 'captcha.png');

      const captchaMessage = await message.channel.send({
        content: `${emojis.bot.succes} | ${await t('captcha_prompt', { user: message.member.displayName })}`,
        files: [attachment],
      });

      const filter = (response) => response.author.id === member.id;
      let attempts = 0;
      const maxAttempts = 3;
      const captchaTimeout = 50000;

      const checkCaptcha = async () => {
        const response = await message.channel
          .awaitMessages({
            filter,
            max: 1,
            time: captchaTimeout,
            errors: ['time'],
          })
          .catch(() => null);

        if (!response) {
          const timeoutMsg = await message.channel.send(
            `${emojis.bot.error} | ${await t('error_timeout', { user: message.member.displayName })}`
          );
          setTimeout(() => timeoutMsg.delete().catch(() => {}), 5000);
          setTimeout(() => captchaMessage.delete().catch(() => {}), 5000);
          return;
        }

        const userResponse = response.first().content.trim();
        if (userResponse === captcha) {
          if (customRoleID) {
            try {
              const oldRole = await guild.roles.fetch(customRoleID);
              if (oldRole && member.roles.cache.has(customRoleID)) {
                await member.roles.remove(customRoleID);
              }
            } catch (err) {
              console.error('Custom role removal error:', err);
            }
          }

          for (const id of roleIDs) {
            try {
              await member.roles.add(id);
            } catch (err) {
              console.error(
                `Rol eklenemedi (${id}) -> ${member.user.tag}:`,
                err
              );
            }
          }

          const successMessage = await message.channel.send(
            `${emojis.bot.succes} | ${await t('success_verified', { user: member.id })}`
          );
          setTimeout(() => successMessage.delete().catch(() => {}), 5000);
          setTimeout(() => message.delete().catch(() => {}), 5000);
          setTimeout(() => captchaMessage.delete().catch(() => {}), 5000);
          setTimeout(
            () =>
              response
                .first()
                .delete()
                .catch(() => {}),
            5000
          );
        } else {
          attempts++;
          if (attempts < maxAttempts) {
            const retryMsg = await message.channel.send(
              `${emojis.bot.error} | ${await t('error_wrong_captcha', { remaining: maxAttempts - attempts })}`
            );
            setTimeout(() => retryMsg.delete().catch(() => {}), 5000);
            setTimeout(
              () =>
                response
                  .first()
                  .delete()
                  .catch(() => {}),
              5000
            );
            return checkCaptcha();
          } else {
            const failureMsg = await message.channel.send(
              `${emojis.bot.error} | ${await t('error_verification_failed')}`
            );
            setTimeout(() => failureMsg.delete().catch(() => {}), 5000);
            setTimeout(
              () =>
                response
                  .first()
                  .delete()
                  .catch(() => {}),
              5000
            );
            setTimeout(() => captchaMessage.delete().catch(() => {}), 5000);
            return;
          }
        }
      };

      checkCaptcha();
      setTimeout(() => captchaMessage.delete().catch(() => {}), captchaTimeout);
    } catch (error) {
      console.error('An error occurred during verification:', error);
      return await errorReply(
        message,
        `${emojis.bot.error} | ${await t('error_generic', { user: message.member.displayName })}`,
        8000
      );
    }
  },
};

