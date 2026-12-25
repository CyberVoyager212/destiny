const { getLang, loadCommandLang, formatText, getUserLang } = require('./languageHelper');

/**
 * Get localized string for utils module
 * @param {string} userId - Discord user ID
 * @param {string} key - Translation key in utils.json
 * @param {Object} placeholders - Placeholders to replace
 * @returns {Promise<string>} Localized text
 */
async function getUtilLang(userId, key, placeholders = {}) {
  return await getLang(userId, 'utils', key, placeholders);
}

/**
 * Get all util texts for a language (sync)
 * @param {string} lang - Language code
 * @returns {Object} All util translations
 */
function getUtilTextsSync(lang) {
  return loadCommandLang('utils', lang) || loadCommandLang('utils', 'en') || {};
}

/**
 * Get all util texts for a user
 * @param {string} userId - Discord user ID
 * @returns {Promise<Object>} All util translations
 */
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
