const fs = require('fs');
const botConfig = require('../../../botConfig.js');
const detectIssueType = require('./detectIssueType');
const makeEmbed = require('./makeEmbed');

const SPAM_PROTECT_WINDOW_MS = 10_000;
const SPAM_PROTECT_MAX = 5;
const STACK_MAX_LENGTH = 1800;

const recentReports = [];
function canSendReport() {
  const now = Date.now();
  for (let i = recentReports.length - 1; i >= 0; i--) {
    if (now - recentReports[i] > SPAM_PROTECT_WINDOW_MS) recentReports.splice(i, 1);
  }
  if (recentReports.length >= SPAM_PROTECT_MAX) return false;
  recentReports.push(now);
  return true;
}

let isReporting = false;

async function reportError(client, err, context = {}) {
  // If debug is false in botConfig, do NOT log anywhere!
  if (botConfig && botConfig.debug === false) return;

  if (isReporting) return; // Prevent recursion
  isReporting = true;

  try {
    if (!canSendReport()) {
      isReporting = false;
      return;
    }

    const issue = detectIssueType(err);

    if (issue === 'RateLimit' || context.skipChannel) {
      isReporting = false;
      return;
    }

    const title = `Error: ${issue}`;
    const description = `${(err && err.message) || String(err) || 'Bilinmeyen hata'}\n\nContext: ${context.note || '—'}`;

    const stack = (err && (err.stack || String(err))) || 'Yok';
    const shortStack = stack.length > STACK_MAX_LENGTH ? stack.slice(0, STACK_MAX_LENGTH) + '\n... (truncated)' : stack;

    const fields = [
      { name: 'Tip', value: issue, inline: true },
      { name: 'Node Uptime', value: `${process.uptime().toFixed(2)}s`, inline: true },
      { name: 'Bellek', value: `${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB`, inline: true },
      { name: 'Stack (kısa)', value: '```\n' + shortStack.replace(/```/g, "` ` `") + '\n```' },
      { name: 'Context', value: JSON.stringify({ event: context.event || 'unknown', extra: context.extra || null }, null, 2).slice(0, 1024) },
    ];

    const embed = makeEmbed(title, description, fields);

    const channelId = botConfig && botConfig.logChannelId;
    if (!channelId || !client) {
      isReporting = false;
      return;
    }

    let channel = client.channels.cache.get(channelId);
    if (!channel) {
      try { channel = await client.channels.fetch(channelId); } catch (e) {}
    }

    if (!channel) {
      isReporting = false;
      return;
    }

    try {
      await channel.send({ embeds: [embed] });
    } catch (sendErr) {
      try {
        const text = `**${title}**\n${description}\n\n\`\`\`\n${shortStack}\n\`\`\``.slice(0, 2000);
        await channel.send({ content: text });
      } catch (finalErr) {}
    }
  } catch (fatal) {
  } finally {
    isReporting = false;
  }
}

module.exports = { reportError };

