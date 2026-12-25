const { MessageEmbed, MessageActionRow, MessageButton, MessageSelectMenu } = require('discord.js');
const emojis = require('../../emoji.json');

const FEATURES = [
  'profanity',
  'antispam',
  'antiinvite',
  'antilink',
  'massmention',
  'anticaps',
  'repeated',
  'antiattachment',
  'emojiSpam',
  'minAccountAge',
];

function defaultConfig() {
  return {
    _version: 2,
    enabled: true,
    muteRoleId: null,
    features: {
      profanity: {
        enabled: true,
        words: ['fuck', 'shit', 'bitch', 'asshole', 'cunt', 'nigger', 'faggot', 'whore', 'slut', 'bastard', 'dick', 'pussy', 'cock'],
        action: 'delete',
      },
      antispam: {
        enabled: true,
        messages: 5,
        interval: 7,
        action: 'mute',
        muteMinutes: 10,
      },
      antiinvite: { enabled: true, action: 'delete' },
      antilink: { enabled: false, action: 'delete' },
      massmention: { enabled: true, threshold: 5, action: 'delete' },
      anticaps: {
        enabled: true,
        thresholdPercent: 70,
        minLength: 8,
        action: 'delete',
      },
      repeated: { enabled: true, repeats: 3, action: 'delete' },
      antiattachment: { enabled: false, action: 'delete' },
      emojiSpam: { enabled: false, threshold: 10, action: 'delete' },
      minAccountAge: { enabled: false, days: 3, action: 'kick' },
    },
    ignoreRoles: [],
    ignoreChannels: [],
  };
}

async function buildStatusEmbed(guild, cfg, t) {
  let generalText = await t('field_general_body', {
    status: cfg.enabled ? await t('status_on') : await t('status_off'),
    ignoreRoles: (cfg.ignoreRoles || []).length
      ? (() => { const s = cfg.ignoreRoles.map((r) => `<@&${r}>`).join(', '); return s.length > 1000 ? s.slice(0, 1000) + '…' : s; })()
      : await t('none'),
    ignoreChannels: (cfg.ignoreChannels || []).length
      ? (() => { const s = cfg.ignoreChannels.map((c) => `<#${c}>`).join(', '); return s.length > 1000 ? s.slice(0, 1000) + '…' : s; })()
      : await t('none'),
  });
  if (generalText.length > 1000) generalText = generalText.slice(0, 1000) + '…';

  const embed = new MessageEmbed()
    .setTitle(await t('embed_title', { guild: guild.name }))
    .setColor(cfg.enabled ? 'GREEN' : 'DARK_RED')
    .setThumbnail(guild.iconURL({ dynamic: true }))
    .setDescription(
      cfg.enabled
        ? await t('embed_desc_enabled')
        : await t('embed_desc_disabled'),
    )
    .addField(
      await t('field_general'),
      generalText,
      false,
    );

  const list = [];
  for (const f of FEATURES) {
    const feat = cfg.features[f] || {};
    const en = feat.enabled ? '✅' : '❌';
    let short = '';
    if (f === 'profanity') short = await t('short_words', { count: (feat.words || []).length });
    if (f === 'antispam')
      short = `(${await t('short_antispam', { messages: feat.messages || '?', interval: feat.interval || '?' })})`;
    list.push(`• **${f}** ${en} ${short}`);
  }

  let featuresText = list.join('\n') || await t('none');
  if (featuresText.length > 1000) featuresText = featuresText.slice(0, 1000) + '…';
  embed.addField(await t('field_features'), featuresText, false);
  embed.setFooter({ text: await t('embed_footer') });
  return embed;
}

async function makeMainComponents(cfg, t) {
  const toggleButton = new MessageButton()
    .setCustomId('toggle_enabled')
    .setLabel(cfg.enabled ? await t('btn_disable') : await t('btn_enable'))
    .setStyle(cfg.enabled ? 'DANGER' : 'SUCCESS');

  const featureOptions = [];
  for (const f of FEATURES) {
    featureOptions.push({
      label: f,
      value: f,
      description: await t('select_option_desc', { feature: f }),
    });
  }

  const featureSelect = new MessageSelectMenu()
    .setCustomId('feature_select')
    .setPlaceholder(await t('select_placeholder'))
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(featureOptions);

  const profanityBtn = new MessageButton()
    .setCustomId('profanity_manage')
    .setLabel(await t('btn_profanity'))
    .setStyle('PRIMARY');

  const ignoreManage = new MessageButton()
    .setCustomId('ignore_manage')
    .setLabel(await t('btn_ignore'))
    .setStyle('SECONDARY');

  const exportBtn = new MessageButton()
    .setCustomId('export_config')
    .setLabel('Export JSON')
    .setStyle('SUCCESS');

  const importBtn = new MessageButton()
    .setCustomId('import_config')
    .setLabel('Import JSON')
    .setStyle('PRIMARY');

  const resetBtn = new MessageButton()
    .setCustomId('reset_confirm')
    .setLabel(await t('btn_reset'))
    .setStyle('DANGER');

  const closeBtn = new MessageButton()
    .setCustomId('close_panel')
    .setLabel(await t('btn_close'))
    .setStyle('SECONDARY');

  const row1 = new MessageActionRow().addComponents(
    toggleButton,
    profanityBtn,
    ignoreManage,
  );
  const row2 = new MessageActionRow().addComponents(featureSelect);
  const row3 = new MessageActionRow().addComponents(
    exportBtn,
    importBtn,
    resetBtn,
    closeBtn,
  );
  return [row1, row2, row3];
}

async function makeFeatureDetailComponents(feature, cfg, t) {
  const toggle = new MessageButton()
    .setCustomId(`feature_toggle::${feature}`)
    .setLabel(
      cfg.features[feature] && cfg.features[feature].enabled ? await t('btn_off') : await t('btn_on'),
    )
    .setStyle('PRIMARY');

  const configure = new MessageButton()
    .setCustomId(`feature_config::${feature}`)
    .setLabel(await t('btn_configure'))
    .setStyle('SECONDARY');

  const back = new MessageButton()
    .setCustomId('back_main')
    .setLabel(await t('btn_back'))
    .setStyle('SECONDARY');

  const row = new MessageActionRow().addComponents(toggle, configure, back);
  return [row];
}

async function buildFeatureDetailEmbed(feature, cfg, t) {
  const feat = cfg.features[feature] || {};
  return new MessageEmbed()
    .setTitle(`${emojis.bot.succes} | ${await t('detail_title', { feature })}`)
    .setDescription(
      `${await t('detail_current')}\n\`\`\`json\n${JSON.stringify(feat, null, 2)}\n\`\`\``,
    );
}

function parseBoolean(value) {
  const v = String(value || '')
    .trim()
    .toLowerCase();
  if (['true', '1', 'evet', 'on', 'açık', 'acik'].includes(v)) return true;
  if (['false', '0', 'hayır', 'hayir', 'off', 'kapalı', 'kapali'].includes(v))
    return false;
  return null;
}

async function parseFeatureConfigInput(feature, input, currentFeature, t) {
  const tr = t || (async (k) => k);
  let updates = null;
  const trimmed = String(input || '').trim();
  if (!trimmed) throw new Error(await tr('err_empty_data'));

  if (trimmed.startsWith('{')) {
    updates = JSON.parse(trimmed);
  } else {
    updates = {};
    const parts = trimmed.split(/\s+/).filter(Boolean);
    for (const part of parts) {
      const [rawKey, ...rawValue] = part.split('=');
      if (!rawKey || !rawValue.length) continue;
      updates[rawKey] = rawValue.join('=');
    }
  }

  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    throw new Error(await tr('err_not_object'));
  }

  const next = { ...(currentFeature || {}) };
  for (const [key, value] of Object.entries(updates)) {
    if (key === 'enabled') {
      const parsed = typeof value === 'boolean' ? value : parseBoolean(value);
      if (parsed === null) throw new Error(await tr('err_enabled_value'));
      next.enabled = parsed;
      continue;
    }

    if (key === 'action') {
      const action = String(value || '').toLowerCase();
      if (!['delete', 'warn', 'mute', 'kick', 'ban'].includes(action)) {
        throw new Error(await tr('err_action_value'));
      }
      next.action = action;
      continue;
    }

    if (key === 'words') {
      next.words = Array.isArray(value)
        ? value.map((x) => String(x).toLowerCase()).filter(Boolean)
        : String(value)
            .split(',')
            .map((x) => x.trim().toLowerCase())
            .filter(Boolean);
      continue;
    }

    const numberFields = [
      'messages',
      'interval',
      'muteMinutes',
      'threshold',
      'thresholdPercent',
      'minLength',
      'repeats',
      'days',
    ];

    if (numberFields.includes(key)) {
      const num = Number(value);
      if (!Number.isFinite(num) || num < 0) {
        throw new Error(await tr('err_number_value', { key }));
      }
      next[key] = Math.floor(num);
      continue;
    }

    next[key] = value;
  }

  return next;
}

async function getFeatureConfigHelp(feature, cfg, t) {
  const feat = cfg.features[feature] || {};
  const generic = await t('config_generic');

  const examples = {
    profanity: await t('ex_profanity'),
    antispam: await t('ex_antispam'),
    antiinvite: await t('ex_antiinvite'),
    antilink: await t('ex_antilink'),
    massmention: await t('ex_massmention'),
    anticaps: await t('ex_anticaps'),
    repeated: await t('ex_repeated'),
    antiattachment: await t('ex_antiattachment'),
    emojiSpam: await t('ex_emojispam'),
    minAccountAge: await t('ex_minaccountage'),
  };

  return (
    await t('config_prompt', { feature }) +
    `${generic}\n${examples[feature] || ''}\n` +
    `${await t('config_current')}\n\`\`\`json\n${JSON.stringify(feat, null, 2)}\n\`\`\``
  );
}

module.exports = {
  FEATURES,
  defaultConfig,
  buildStatusEmbed,
  makeMainComponents,
  makeFeatureDetailComponents,
  buildFeatureDetailEmbed,
  parseBoolean,
  parseFeatureConfigInput,
  getFeatureConfigHelp,
};
