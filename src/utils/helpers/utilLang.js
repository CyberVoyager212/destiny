const { getLang, loadCommandLang, formatText, getUserLang } = require('./languageHelper');

async function getUtilLang(userId, key, placeholders = {}) {
  return await getLang(userId, 'utils', key, placeholders);
}

function getUtilTextsSync(lang) {
  return loadCommandLang('utils', lang) || loadCommandLang('utils', 'en') || {};
}

async function getUtilTexts(userId) {
  const lang = await getUserLang(userId);
  return getUtilTextsSync(lang);
}

module.exports = {
  getUtilLang,
  getUtilTexts,
  getUtilTextsSync,
  formatText,
};
