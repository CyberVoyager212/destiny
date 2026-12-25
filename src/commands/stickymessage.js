const { MessageEmbed } = require('discord.js');
const { errorReply } = require('../utils/helpers/errorReply');
const { getUserLang, getLang } = require('../utils/helpers/languageHelper');
const emojis = require('../emoji.json');

exports.help = {
  name: 'stickymessage',
  usage: 'stickymessage <add|delete|list>',
  description: 'Add, remove, or list sticky messages in channels.',
  category: 'System',
  cooldown: 5,
  permissions: ['ADMINISTRATOR'],
};


exports.execute = async (client, message, args) => {
  const sub = args[0]?.toLowerCase();
  const db = client.db;
  const guild = message.guild;
  const channel = message.channel;
  const filter = (m) => m.author.id === message.author.id;
  const t = async (key, ph = {}) =>
    await getLang(message.author.id, 'stickymessage', key, ph);
  const isGeç = (s) => {
    const v = (s || '').trim().toLowerCase();
    return v === 'geç' || v === 'skip';
  };

  const safeDelete = (m, delay = 5000) => {
    if (!m) return;
    setTimeout(() => {
      try {
        m.delete().catch(() => {});
      } catch {}
    }, delay);
  };

  const ensureAssetsChannel = async (targetChannelId, authorId) => {
    const preferredName = `sticky-assets-${targetChannelId}-${Date.now()}`;
    let assets = guild.channels.cache.find(
      (c) => c.name === preferredName && c.type === 'GUILD_TEXT',
    );
    if (!assets) {
      assets = guild.channels.cache.find(
        (c) => c.name === 'sticky-assets' && c.type === 'GUILD_TEXT',
      );
    }
    if (assets) return assets;

    try {
      const ch = await guild.channels.create(preferredName, {
        type: 'GUILD_TEXT',
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: ['VIEW_CHANNEL'] },
          {
            id: authorId,
            allow: ['VIEW_CHANNEL', 'SEND_MESSAGES', 'READ_MESSAGE_HISTORY'],
          },
          {
            id: client.user.id,
            allow: [
              'VIEW_CHANNEL',
              'SEND_MESSAGES',
              'ATTACH_FILES',
              'MANAGE_WEBHOOKS',
            ],
          },
        ],
        reason: 'Sticky assets kanalı (yapışkan mesaj görselleri) oluşturuldu.',
      });
      return ch;
    } catch (err) {
      console.error('Assets kanalı oluşturulamadı:', err);
      try {
        const ch2 = await guild.channels.create('sticky-assets', {
          type: 'GUILD_TEXT',
          permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: ['VIEW_CHANNEL'] },
            {
              id: authorId,
              allow: ['VIEW_CHANNEL', 'SEND_MESSAGES', 'READ_MESSAGE_HISTORY'],
            },
            {
              id: client.user.id,
              allow: [
                'VIEW_CHANNEL',
                'SEND_MESSAGES',
                'ATTACH_FILES',
                'MANAGE_WEBHOOKS',
              ],
            },
          ],
          reason:
            'Sticky assets kanalı (yapışkan mesaj görselleri) oluşturuldu.',
        });
        return ch2;
      } catch (err2) {
        console.error('Assets kanalı (fallback) oluşturulamadı:', err2);
        return null;
      }
    }
  };

  const saveAttachmentToAssets = async (assetsChannel, attachmentUrl) => {
    if (!assetsChannel) return null;
    const m = await assetsChannel.send({ files: [attachmentUrl] });
    const att = m.attachments.first();
    return att ? { url: att.url, messageId: m.id } : null;
  };

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const tryDeleteDbKey = async (key, attempts = 3, delay = 400) => {
    for (let i = 0; i < attempts; i++) {
      try {
        if (db && typeof db.delete === 'function') {
          await db.delete(key);
        } else if (db && typeof db.del === 'function') {
          await db.del(key);
        } else if (db && typeof db.set === 'function') {
          await db.set(key, null);
        }
      } catch (e) {
        console.warn('DB delete attempt failed', e);
      }
      try {
        const check = await db.get(key).catch(() => null);
        if (!check) return true;
      } catch {}
      await wait(delay);
    }
    return false;
  };
  if (['add'].includes(sub)) {
    const inlineText = args.slice(1).join(' ');

    const inlineParts =
      inlineText && inlineText.includes(';')
        ? inlineText
            .split(';')
            .map((p) => {
              const v = p.trim();
              return v.toLowerCase() === 'skip' ? 'geç' : v;
            })
            .filter(Boolean)
        : null;

    const cleanup = [];
    const pushCleanup = (m) => {
      if (m) cleanup.push(m);
    };

    try {
      if (inlineParts) {
        const channelPart = inlineParts[0];
        const chMatch =
          channelPart.match(/<#(\d+)>/) || channelPart.match(/(\d{17,19})/);
        if (!chMatch) throw new Error(await t('err_invalid_channel_inline'));
        const targetChannelId = chMatch[1];
        const targetChannel = guild.channels.cache.get(targetChannelId);
        if (!targetChannel || targetChannel.type !== 'GUILD_TEXT')
          throw new Error(await t('err_no_text_channel_inline'));

        const typePart = (inlineParts[1] || 'düz').toLowerCase();
        const stored = {
          channelId: targetChannel.id,
          createdBy: message.author.id,
          createdAt: Date.now(),
        };

        let assetsChannel = null;
        const maybeCreateAssets = async (needs) => {
          if (!needs) return null;
          if (!assetsChannel)
            assetsChannel = await ensureAssetsChannel(
              targetChannel.id,
              message.author.id,
            );
          if (assetsChannel) stored.assetsChannelId = assetsChannel.id;
          return assetsChannel;
        };

        if (typePart === 'webhook') {
          let cursor = 2;
          const webhookNameCandidate = inlineParts[cursor] || '';
          let webhookName =
            webhookNameCandidate.toLowerCase() === 'geç' ||
            webhookNameCandidate.trim() === ''
              ? message.author.username
              : webhookNameCandidate;
          cursor++;

          const webhookModeCandidate = (
            inlineParts[cursor] || 'plain'
          ).toLowerCase();
          const webhookMode = ['embed', 'plain', 'düz'].includes(
            webhookModeCandidate,
          )
            ? webhookModeCandidate
            : 'plain';
          if (['embed', 'plain', 'düz'].includes(webhookModeCandidate))
            cursor++;

          if (webhookMode === 'embed') {
            const embedTitle =
              (inlineParts[cursor] || '').toLowerCase() === 'geç'
                ? null
                : inlineParts[cursor] || null;
            cursor++;
            const embedDesc = inlineParts[cursor] || '';
            cursor++;
            const profileUrlPart = inlineParts[cursor] || 'geç';
            cursor++;
            const imageUrlPart = inlineParts[cursor] || 'geç';
            cursor++;

            const needsAssets =
              (profileUrlPart && profileUrlPart !== 'geç') ||
              (imageUrlPart && imageUrlPart !== 'geç');
            await maybeCreateAssets(needsAssets);
            if (profileUrlPart && profileUrlPart !== 'geç' && assetsChannel) {
              const saved = await saveAttachmentToAssets(
                assetsChannel,
                profileUrlPart,
              );
              if (saved) {
                stored.profileUrl = saved.url;
                stored.profileAssetMessageId = saved.messageId;
              }
            }
            if (imageUrlPart && imageUrlPart !== 'geç' && assetsChannel) {
              const saved = await saveAttachmentToAssets(
                assetsChannel,
                imageUrlPart,
              );
              if (saved) {
                stored.webhookImageUrl = saved.url;
                stored.webhookImageAssetMessageId = saved.messageId;
              }
            }

            const embed = new MessageEmbed();
            if (embedTitle) embed.setTitle(embedTitle);
            embed.setDescription(embedDesc);
            if (stored.webhookImageUrl) embed.setImage(stored.webhookImageUrl);
            embed.setColor('#2f3136');

            const webhookOptions = {};
            if (stored.profileUrl) webhookOptions.avatar = stored.profileUrl;
            const createdWebhook = await targetChannel.createWebhook(
              webhookName,
              webhookOptions,
            );
            stored.webhook = {
              id: createdWebhook.id,
              token: createdWebhook.token || null,
              name: createdWebhook.name,
            };
            const sent = await createdWebhook.send({
              username: webhookName,
              avatarURL: stored.profileUrl || undefined,
              embeds: [embed],
            });

            stored.type = 'webhook-embed';
            stored.embed = {
              title: embedTitle,
              description: embedDesc,
              image: stored.webhookImageUrl || null,
            };
            stored.messageId = sent.id;
            stored.postedAt = Date.now();
          } else {
            const text = inlineParts[cursor] || '';
            cursor++;
            const profileUrlPart = inlineParts[cursor] || 'geç';
            cursor++;
            const imageUrlPart = inlineParts[cursor] || 'geç';
            cursor++;

            const needsAssets =
              (profileUrlPart && profileUrlPart !== 'geç') ||
              (imageUrlPart && imageUrlPart !== 'geç');
            await maybeCreateAssets(needsAssets);
            if (profileUrlPart && profileUrlPart !== 'geç' && assetsChannel) {
              const saved = await saveAttachmentToAssets(
                assetsChannel,
                profileUrlPart,
              );
              if (saved) {
                stored.profileUrl = saved.url;
                stored.profileAssetMessageId = saved.messageId;
              }
            }
            if (imageUrlPart && imageUrlPart !== 'geç' && assetsChannel) {
              const saved = await saveAttachmentToAssets(
                assetsChannel,
                imageUrlPart,
              );
              if (saved) {
                stored.webhookImageUrl = saved.url;
                stored.webhookImageAssetMessageId = saved.messageId;
              }
            }

            const webhookOptions = {};
            if (stored.profileUrl) webhookOptions.avatar = stored.profileUrl;
            const createdWebhook = await targetChannel.createWebhook(
              webhookName,
              webhookOptions,
            );
            stored.webhook = {
              id: createdWebhook.id,
              token: createdWebhook.token || null,
              name: createdWebhook.name,
            };
            const sendOptions = {
              username: webhookName,
              avatarURL: stored.profileUrl || undefined,
              content: text || undefined,
            };
            if (stored.webhookImageUrl)
              sendOptions.files = [stored.webhookImageUrl];
            const sent = await createdWebhook.send(sendOptions);

            stored.type = 'webhook-plain';
            stored.content = text;
            stored.messageId = sent.id;
            stored.postedAt = Date.now();
          }
        } else if (typePart === 'embed') {
          const title =
            (inlineParts[2] || '').toLowerCase() === 'geç'
              ? null
              : inlineParts[2] || null;
          const desc = inlineParts[3] || '';
          const imagePart = inlineParts[4] || 'geç';
          if (imagePart && imagePart !== 'geç') {
            const assets = await ensureAssetsChannel(
              targetChannel.id,
              message.author.id,
            );
            if (assets) {
              const saved = await saveAttachmentToAssets(assets, imagePart);
              if (saved) {
                stored.embedImageUrl = saved.url;
                stored.embedImageAssetMessageId = saved.messageId;
                stored.assetsChannelId = assets.id;
              }
            }
          }
          const embed = new MessageEmbed();
          if (title) embed.setTitle(title);
          embed.setDescription(desc);
          if (stored.embedImageUrl) embed.setImage(stored.embedImageUrl);
          embed.setColor('#2f3136');
          const sent = await targetChannel.send({ embeds: [embed] });
          stored.type = 'bot-embed';
          stored.embed = {
            title: title || null,
            description: desc,
            image: stored.embedImageUrl || null,
          };
          stored.messageId = sent.id;
          stored.postedAt = Date.now();
        } else {
          const text = inlineParts[2] || '';
          const imagePart = inlineParts[3] || 'geç';
          if (imagePart && imagePart !== 'geç') {
            const assets = await ensureAssetsChannel(
              targetChannel.id,
              message.author.id,
            );
            if (assets) {
              const saved = await saveAttachmentToAssets(assets, imagePart);
              if (saved) {
                stored.plainImageUrl = saved.url;
                stored.plainImageAssetMessageId = saved.messageId;
                stored.assetsChannelId = assets.id;
              }
            }
          }
          const sent = stored.plainImageUrl
            ? await targetChannel.send({
                content: text,
                files: [stored.plainImageUrl],
              })
            : await targetChannel.send({ content: text });
          stored.type = 'bot-plain';
          stored.content = text;
          stored.messageId = sent.id;
          stored.postedAt = Date.now();
        }

        await db.set(`stickyMessage_${targetChannel.id}`, stored);

        const ok = await channel.send(
          await t('ok_inline_added', {
            user: message.member.displayName,
          }),
        );
        pushCleanup(ok);
        safeDelete(ok, 5000);
        safeDelete(message, 5000);
        return;
      }

      const prompts = [];
      const replies = [];
      const ask = async (text, time = 60000) => {
        const q = await channel.send(text);
        prompts.push(q);
        const collected = await channel.awaitMessages({
          filter,
          max: 1,
          time,
          errors: ['time'],
        });
        const r = collected.first();
        replies.push(r);
        return r;
      };

      let targetReply = null;
      if (message.mentions.channels.first()) {
        targetReply = { content: `<#${message.mentions.channels.first().id}>` };
      } else {
        targetReply = await ask(
          await t('ask_target_channel', {
            user: message.member.displayName,
          }),
        );
      }
      pushCleanup(targetReply);

      const channelIdMatch =
        targetReply.content.match(/<#(\d+)>/) ||
        targetReply.content.match(/(\d{17,19})/);
      if (!channelIdMatch) throw new Error(await t('err_invalid_channel'));
      const targetChannelId = channelIdMatch[1];
      const targetChannel = guild.channels.cache.get(targetChannelId);
      if (!targetChannel || targetChannel.type !== 'GUILD_TEXT')
        throw new Error(await t('err_not_text_channel'));

      const typeReply = await ask(
        await t('ask_send_type', { user: message.member.displayName }),
      );
      pushCleanup(typeReply);
      const rawType = (typeReply.content || 'düz').trim().toLowerCase();
      const sendType = isGeç(typeReply.content) || !rawType ? 'düz' : rawType;

      const stored = {
        channelId: targetChannel.id,
        createdBy: message.author.id,
        createdAt: Date.now(),
      };
      let assetsChannel = null;
      const maybeCreateAssetsChannel = async () => {
        if (assetsChannel) return assetsChannel;
        assetsChannel = await ensureAssetsChannel(
          targetChannel.id,
          message.author.id,
        );
        if (assetsChannel) stored.assetsChannelId = assetsChannel.id;
        return assetsChannel;
      };

      if (sendType === 'webhook') {
        const webhookNameReply = await ask(await t('ask_webhook_name'));
        pushCleanup(webhookNameReply);
        const webhookNameRaw = (webhookNameReply.content || '').trim();
        const webhookName =
          !webhookNameRaw || isGeç(webhookNameRaw)
            ? message.author.username
            : webhookNameRaw;

        const profileReply = await ask(await t('ask_webhook_profile'));
        pushCleanup(profileReply);
        if (
          !isGeç(profileReply.content) &&
          profileReply.attachments &&
          profileReply.attachments.size
        ) {
          await maybeCreateAssetsChannel();
          const att = profileReply.attachments.first();
          const saved = await saveAttachmentToAssets(assetsChannel, att.url);
          if (saved) {
            stored.profileUrl = saved.url;
            stored.profileAssetMessageId = saved.messageId;
          }
        }

        const imageReply = await ask(await t('ask_webhook_image'));
        pushCleanup(imageReply);
        if (
          !isGeç(imageReply.content) &&
          imageReply.attachments &&
          imageReply.attachments.size
        ) {
          await maybeCreateAssetsChannel();
          const att = imageReply.attachments.first();
          const saved = await saveAttachmentToAssets(assetsChannel, att.url);
          if (saved) {
            stored.webhookImageUrl = saved.url;
            stored.webhookImageAssetMessageId = saved.messageId;
          }
        }

        const webhookModeReply = await ask(await t('ask_webhook_mode'));
        pushCleanup(webhookModeReply);
        const webhookModeRaw = (webhookModeReply.content || 'düz')
          .trim()
          .toLowerCase();
        const webhookMode = isGeç(webhookModeReply.content) || !webhookModeRaw ? 'düz' : webhookModeRaw;

        if (webhookMode === 'embed') {
          const titleReply = await ask(await t('ask_embed_title'));
          pushCleanup(titleReply);
          const descReply = await ask(await t('ask_embed_desc'));
          pushCleanup(descReply);

          const embed = new MessageEmbed();
          const titleNorm = (titleReply.content || '').trim();
          if (titleNorm && !isGeç(titleReply.content))
            embed.setTitle(titleNorm);
          const descNorm = (descReply.content || '').trim();
          embed.setDescription(descNorm || '');
          if (stored.webhookImageUrl) embed.setImage(stored.webhookImageUrl);
          embed.setColor('#2f3136');

          const webhookOptions = {};
          if (stored.profileUrl) webhookOptions.avatar = stored.profileUrl;
          const createdWebhook = await targetChannel.createWebhook(
            webhookName,
            webhookOptions,
          );
          stored.webhook = {
            id: createdWebhook.id,
            token: createdWebhook.token || null,
            name: createdWebhook.name,
          };
          const sent = await createdWebhook.send({
            username: webhookName,
            avatarURL: stored.profileUrl || undefined,
            embeds: [embed],
          });

          stored.type = 'webhook-embed';
          stored.embed = {
            title:
              titleNorm && !isGeç(titleReply.content) ? titleNorm : null,
            description: descNorm || '',
            image: stored.webhookImageUrl || null,
          };
          stored.messageId = sent.id;
          stored.postedAt = Date.now();
        } else {
          const textReply = await ask(await t('ask_plain_text_webhook'));
          pushCleanup(textReply);
          const textNorm = (textReply.content || '').trim();
          const webhookOptions = {};
          if (stored.profileUrl) webhookOptions.avatar = stored.profileUrl;
          const createdWebhook = await targetChannel.createWebhook(
            webhookName,
            webhookOptions,
          );
          stored.webhook = {
            id: createdWebhook.id,
            token: createdWebhook.token || null,
            name: createdWebhook.name,
          };

          const sendOptions = {
            username: webhookName,
            avatarURL: stored.profileUrl || undefined,
            content: !isGeç(textReply.content) && textNorm ? textNorm : undefined,
          };
          if (stored.webhookImageUrl)
            sendOptions.files = [stored.webhookImageUrl];
          const sent = await createdWebhook.send(sendOptions);

          stored.type = 'webhook-plain';
          stored.content = !isGeç(textReply.content) ? textNorm : '';
          stored.messageId = sent.id;
          stored.postedAt = Date.now();
        }
      } else if (sendType === 'embed') {
        const titleReply = await ask(await t('ask_embed_title'));
        pushCleanup(titleReply);
        const descReply = await ask(await t('ask_embed_desc'));
        pushCleanup(descReply);
        const imageReply = await ask(await t('ask_embed_image'));
        pushCleanup(imageReply);

        if (!isGeç(imageReply.content) && imageReply.attachments && imageReply.attachments.size) {
          await maybeCreateAssetsChannel();
          const att = imageReply.attachments.first();
          const saved = await saveAttachmentToAssets(assetsChannel, att.url);
          if (saved) {
            stored.embedImageUrl = saved.url;
            stored.embedImageAssetMessageId = saved.messageId;
          }
        }

        const embed = new MessageEmbed();
        const titleNorm = (titleReply.content || '').trim();
        if (titleNorm && !isGeç(titleReply.content))
          embed.setTitle(titleNorm);
        const descNorm = (descReply.content || '').trim();
        embed.setDescription(descNorm || '');
        if (stored.embedImageUrl) embed.setImage(stored.embedImageUrl);
        embed.setColor('#2f3136');
        const sent = await targetChannel.send({ embeds: [embed] });
        stored.type = 'bot-embed';
        stored.embed = {
          title:
            titleNorm && !isGeç(titleReply.content) ? titleNorm : null,
          description: descNorm || '',
          image: stored.embedImageUrl || null,
        };
        stored.messageId = sent.id;
        stored.postedAt = Date.now();
      } else {
        const textReply = await ask(await t('ask_plain_text'));
        pushCleanup(textReply);
        const imageReply = await ask(await t('ask_plain_image'));
        pushCleanup(imageReply);

        if (!isGeç(imageReply.content) && imageReply.attachments && imageReply.attachments.size) {
          await maybeCreateAssetsChannel();
          const att = imageReply.attachments.first();
          const saved = await saveAttachmentToAssets(assetsChannel, att.url);
          if (saved) {
            stored.plainImageUrl = saved.url;
            stored.plainImageAssetMessageId = saved.messageId;
          }
        }

        const textNorm = (textReply.content || '').trim();
        const hasText = !isGeç(textReply.content) && textNorm;
        const sent = stored.plainImageUrl
          ? await targetChannel.send({
              content: hasText ? textNorm : '',
              files: [stored.plainImageUrl],
            })
          : await targetChannel.send({
              content: hasText ? textNorm : '',
            });
        stored.type = 'bot-plain';
        stored.content = hasText ? textNorm : '';
        stored.messageId = sent.id;
        stored.postedAt = Date.now();
      }

      await db.set(`stickyMessage_${targetChannel.id}`, stored);

      const ok = await channel.send(
        await t('ok_added', { user: message.member.displayName }),
      );
      safeDelete(ok, 5000);
      for (const m of prompts) safeDelete(m, 5000);
      for (const r of replies) safeDelete(r, 5000);
      safeDelete(message, 5000);
      return;
    } catch (err) {
      console.error('yapiskanmesaj ekle hata:', err);
      const errMsg = await channel.send(
        await t('err_failed', { error: err.message || err }),
      );
      safeDelete(errMsg, 5000);
      safeDelete(message, 5000);
    }
  } else if (['delete', 'remove'].includes(sub)) {
    const target = message.mentions.channels.first();

    if (!target) {
      const m = await message.reply(
        await t('err_delete_mention', { user: message.member.displayName }),
      );
      safeDelete(m, 5000);
      safeDelete(message, 5000);
      return;
    }

    const key = `stickyMessage_${target.id}`;
    const data = await db.get(key);
    if (!data) {
      const m = await message.reply(
        await t('err_no_sticky', { user: message.member.displayName }),
      );
      safeDelete(m, 5000);
      safeDelete(message, 5000);
      return;
    }

    try {
      const deletedOk = await tryDeleteDbKey(key, 4, 300);
      if (!deletedOk) {
        const m = await message.reply(await t('err_db_delete_failed'));
        safeDelete(m, 7000);
        safeDelete(message, 7000);
        return;
      }

      if (data.messageId) {
        try {
          const m = await target.messages
            .fetch(data.messageId)
            .catch(() => null);
          if (m) await m.delete().catch(() => {});
        } catch (err) {
          console.warn('Yapışkan mesaj silinirken (mesaj) hata:', err);
        }
      }

      if (data.webhook && data.webhook.id) {
        try {
          const webhooks = await target.fetchWebhooks();
          const w = webhooks.get(data.webhook.id);
          if (w) await w.delete().catch(() => {});
        } catch (err) {
          console.warn('Yapışkan webhook silinirken hata:', err);
        }
      }

      if (data.assetsChannelId) {
        try {
          const assets = guild.channels.cache.get(data.assetsChannelId);
          if (assets && assets.id !== target.id) {
            await assets.delete().catch(() => {});
          } else if (assets && assets.id === target.id) {
            console.warn('Assets kanalı hedef kanal ile aynı, silme atlandı.');
          }
        } catch (err) {
          console.warn('Assets kanalı silinirken hata:', err);
        }
      }

      const ok = await message.reply(
        await t('ok_deleted', {
          user: message.member.displayName,
          channel: target.toString(),
        }),
      );
      safeDelete(ok, 5000);
      safeDelete(message, 5000);
      return;
    } catch (err) {
      console.error('yapiskanmesaj sil hata:', err);
      const m = await message.reply(
        await t('err_delete_error', { error: err.message || err }),
      );
      safeDelete(m, 5000);
      safeDelete(message, 5000);
      return;
    }
  } else if (sub === 'list') {
    try {
      const all = await db.all();
      const stickyEntries = all.filter(
        (e) => e.id && e.id.startsWith('stickyMessage_'),
      );
      if (!stickyEntries.length) {
        const m = await message.reply(
          await t('err_none_found', { user: message.member.displayName }),
        );
        safeDelete(m, 5000);
        safeDelete(message, 5000);
        return;
      }

      let txt = await t('list_header');
      for (const entry of stickyEntries) {
        const channelId = entry.id.split('_')[1];
        const val = entry.value || {};
        txt += await t('list_entry', {
          channelId,
          type: val.type || await t('unknown'),
          date: val.createdAt ? new Date(val.createdAt).toLocaleString() : '?',
        });
      }

      if (txt.length > 2000) {
        const m = await message.reply(await t('list_too_many'));
        safeDelete(m, 5000);
        safeDelete(message, 5000);
        return;
      }

      const m = await message.reply(`${emojis.bot.succes} | ${txt}`);
      safeDelete(m, 5000);
      safeDelete(message, 5000);
      return;
    } catch (err) {
      console.error('yapiskanmesaj list hata:', err);
      const m = await message.reply(
        await t('err_list_error', { error: err.message || err }),
      );
      safeDelete(m, 5000);
      safeDelete(message, 5000);
      return;
    }
  } else {
    const m = await message.reply(
      await t('err_invalid_sub', { user: message.member.displayName }),
    );
    safeDelete(m, 5000);
    safeDelete(message, 5000);
    return;
  }
};
