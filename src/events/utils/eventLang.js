const { getUserLang, getLang, getCommandLang, formatText, DEFAULT_LANG } = require('../../utils/helpers/languageHelper');

async function getEventLang(userId, key, placeholders = {}) {
  return await getLang(userId, 'events', key, placeholders);
}

async function getEventTexts(userId) {
  const lang = await getUserLang(userId);
  return getCommandLang(lang, 'events');
}

function getEventTextsSync(langCode = DEFAULT_LANG) {
  return getCommandLang(langCode, 'events');
}

module.exports = {
  getEventLang,
  getEventTexts,
  getEventTextsSync,
  formatText,
  getUserLang,
};
