const axios = require('axios');
const botConfig = require('../../../botConfig.js');
const { sendWithTyping } = require('./helpers');
const { getEventLang } = require('../eventLang');
const { getUserLang } = require('../../../utils/helpers/languageHelper');

// Periodic cleanup for aiChatBuffers / aiChatTimeouts so they don't grow forever
const AI_CHAT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const AI_CHAT_BUFFER_MAX_AGE_MS = 10 * 60 * 1000;
setInterval(() => {
  const now = Date.now();
  if (global.aiChatBuffers) {
    for (const [key, buf] of global.aiChatBuffers) {
      if (now - (buf.lastActive || 0) > AI_CHAT_BUFFER_MAX_AGE_MS) {
        if (buf.timer) clearTimeout(buf.timer);
        global.aiChatBuffers.delete(key);
      }
    }
  }
  if (global.aiChatTimeouts) {
    // These timeouts are only 30s; anything still registered after 2 minutes
    // is orphaned (its callback deletes the entry when it fires).
    for (const [key, timeout] of global.aiChatTimeouts) {
      if (!timeout || now - (timeout._aiChatSetAt || 0) > 120000) {
        if (timeout) clearTimeout(timeout);
        global.aiChatTimeouts.delete(key);
      }
    }
  }
}, AI_CHAT_CLEANUP_INTERVAL_MS).unref();

module.exports = async (client, message) => {
  const db = client.db;
  const guildId = message.guild.id;
  const userId = message.author.id;
  const channelId = message.channel.id;
  const content = message.content || '';
  const lower = content.toLowerCase();

  const aiKapali = Boolean(await db.get('bakim_aiKapali'));
  if (aiKapali) return false;

  let isReplyToBot = false;
  if (message.reference && message.reference.messageId) {
    try {
      const referenced = await message.channel.messages.fetch(
        message.reference.messageId,
      );
      if (
        referenced &&
        referenced.author &&
        referenced.author.id === client.user.id
      ) {
        isReplyToBot = true;
      }
    } catch (err) {}
  }

  const botNameFilter = (global.botName || 'destiny').toLowerCase();
  const msgContentTrimmed = content.trim().toLowerCase();

  // Accept both Turkish and English internal command words
  const setupCommands = [
    `${botNameFilter} ?ayarla`,
    `${botNameFilter} ?ayar`,
    `${botNameFilter} ?settings`,
  ];
  const removeCommands = setupCommands.flatMap((cmd) => [
    `${cmd} sil`,
    `${cmd} delete`,
    `${cmd} remove`,
  ]);

  if (setupCommands.includes(msgContentTrimmed)) {
    if (
      message.member &&
      (message.member.permissions.has('ADMINISTRATOR') ||
        message.author.id === (global.botOwnerId || client.config?.ownerId))
    ) {
      await db.set(`ai_chat_channel_${channelId}`, 'active');
      const text = await getEventLang(userId, 'ai_channel_set');
      await message.channel.send(text);
      return true;
    }
  }

  if (removeCommands.includes(msgContentTrimmed)) {
    if (
      message.member &&
      (message.member.permissions.has('ADMINISTRATOR') ||
        message.author.id === (global.botOwnerId || client.config?.ownerId))
    ) {
      await db.delete(`ai_chat_channel_${channelId}`);
      const text = await getEventLang(userId, 'ai_channel_unset');
      await message.channel.send(text);
      return true;
    }
  }

  const botId = client.user.id;
  const isMentioned = message.mentions?.users?.has(botId);
  const hasBotName = lower.includes(botNameFilter);

  const userChatKey = `ai_chat_user_${guildId}_${userId}`;
  const channelChatKey = `ai_chat_channel_${channelId}`;

  let userChatStatus = await db.get(userChatKey);
  const channelChatStatus = await db.get(channelChatKey);

  const stopWords = ['görüşürüz', 'bb', 'baybay', 'ben kaçtım', 'hoşça kal', 'bye', 'goodbye', 'cya'];
  const hasStopWord = stopWords.some((w) => {
    if (w === 'bb') return new RegExp(`\\b${w}\\b`, 'i').test(lower);
    return lower.includes(w);
  });

  if (userChatStatus === 'active' && hasStopWord) {
    await db.delete(userChatKey);
    if (global.aiChatTimeouts?.has(userId)) {
      clearTimeout(global.aiChatTimeouts.get(userId));
      global.aiChatTimeouts.delete(userId);
    }
    const endText = await getEventLang(userId, 'ai_chat_end', { userId });
    await message.channel.send(endText);
    return true;
  }

  if (lower === `${botNameFilter}`) {
    await db.set(userChatKey, 'active');
    const startText = await getEventLang(userId, 'ai_chat_start', { userId });
    await message.channel.send(startText);
    return true;
  }

  const isAiTriggered =
    isMentioned ||
    hasBotName ||
    isReplyToBot ||
    userChatStatus === 'active' ||
    channelChatStatus === 'active';

  if (isAiTriggered) {
    let userMessage = content;
    if (isMentioned)
      userMessage = userMessage
        .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
        .trim();
    if (
      hasBotName &&
      userChatStatus !== 'active' &&
      channelChatStatus !== 'active'
    ) {
      const nameRegex = new RegExp(`\\b${botNameFilter}\\b`, 'gi');
      userMessage = userMessage.replace(nameRegex, '').trim();
    }

    if (!global.aiChatBuffers) global.aiChatBuffers = new Map();
    const aiChatBuffers = global.aiChatBuffers;

    if (userChatStatus === 'active') {
      if (!global.aiChatTimeouts) global.aiChatTimeouts = new Map();
      if (global.aiChatTimeouts.has(userId))
        clearTimeout(global.aiChatTimeouts.get(userId));

      const timeout = setTimeout(async () => {
        await db.delete(userChatKey);
        global.aiChatTimeouts.delete(userId);
      }, 30000);
      timeout._aiChatSetAt = Date.now();

      global.aiChatTimeouts.set(userId, timeout);
    }

    const processAILogic = async (finalMessageText) => {
      const bufferId = `buffer_${channelId}_${userId}`;
      if (aiChatBuffers.has(bufferId)) {
        const bData = aiChatBuffers.get(bufferId);
        if (bData.timer) clearTimeout(bData.timer);
        aiChatBuffers.delete(bufferId);
      }

      const historyKey = `destiny_history_${guildId}_${userId}`;
      let history = (await db.get(historyKey)) || [];

      const userLang = await getUserLang(userId);
      const langNames = {
        tr: 'Turkish', en: 'English', de: 'German', fr: 'French',
        es: 'Spanish', ru: 'Russian', it: 'Italian', zh: 'Chinese', ar: 'Arabic',
      };
      const respondLang = langNames[userLang] || 'English';

      const currentOwnerId =
        global.botOwnerId || client.config?.ownerId || botConfig.ownerId;
      const ownerUser = client.users.cache.get(currentOwnerId);
      const ownerName = ownerUser ? ownerUser.username : 'Developer';

      const systemPrompt = `Your name is ${
        global.botName || 'Destiny'
      }. You were created by ${ownerName}. The user's name is ${
        message.author.username
      }. The current channel is ${message.channel.name}. The server is ${
        message.guild.name
      }. Always respond in ${respondLang}.`;

      await message.channel.sendTyping().catch(() => {});
      const typingTimer = setInterval(
        () => message.channel.sendTyping().catch(() => {}),
        8000,
      );

      try {
        const aiHelper = require('../../../utils/helpers/aiHelper');
        const aiRes = await aiHelper.requestAI(client, message, {
          messages: [
            { role: 'system', content: systemPrompt },
            ...history.slice(-25),
            { role: 'user', content: finalMessageText },
          ],
          max_tokens: 1024,
          temperature: 0.7,
        });

        if (!aiRes.allowed) {
          const warnMsg = await message.channel.send(aiRes.reason);
          setTimeout(() => {
            message.delete().catch(() => {});
            if (warnMsg) warnMsg.delete().catch(() => {});
          }, 5000);
          return;
        }

        let aiReply = aiRes.text || '';
        aiReply = aiReply.trim();

        if (aiReply) {
          await sendWithTyping(message.channel, aiReply, {
            replyTo: message,
          });
          history.push({ role: 'user', content: finalMessageText });
          history.push({ role: 'assistant', content: aiReply });
          if (history.length > 50) history = history.slice(-50);
          await db.set(historyKey, history);
        }
      } catch (err) {
        console.error('AIChat error:', err);
        const apiErrText = await getEventLang(userId, 'ai_api_error');
        message.channel.send(apiErrText).catch(() => {});
      } finally {
        clearInterval(typingTimer);
      }
    };

    const handleBuffer = (msgText) => {
      const bufferId = `buffer_${channelId}_${userId}`;
      if (!aiChatBuffers.has(bufferId)) {
        aiChatBuffers.set(bufferId, {
          messages: [],
          timer: null,
          lastActive: Date.now(),
        });
      }

      const userBuffer = aiChatBuffers.get(bufferId);
      userBuffer.messages.push(msgText);
      userBuffer.lastActive = Date.now();
      if (userBuffer.timer) clearTimeout(userBuffer.timer);

      userBuffer.timer = setTimeout(() => {
        const combinedMessage = userBuffer.messages.join('\n');
        processAILogic(combinedMessage);
      }, 4000);
    };

    handleBuffer(userMessage);
    return true;
  }

  return false;
};
