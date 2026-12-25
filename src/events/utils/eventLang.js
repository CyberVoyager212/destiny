const { getUserLang, getLang, getCommandLang, formatText, DEFAULT_LANG } = require('../../utils/helpers/languageHelper');

/**
 * Get translated event text for a specific user ID
 * @param {string} userId - Discord user ID
 * @param {string} key - Translation key in events.json
 * @param {Object} placeholders - Key-value replacements
 * @returns {Promise<string>} Translated string
 */
async function getEventLang(userId, key, placeholders = {}) {
  return await getLang(userId, 'events', key, placeholders);
}

/**
 * Get all event translations for a specific user ID
 * @param {string} userId - Discord user ID
 * @returns {Promise<Object>} Object containing all event translations
 */
async function getEventTexts(userId) {
  const lang = await getUserLang(userId);
  return getCommandLang(lang, 'events');
}

/**
 * Get all event translations synchronously for a known language code
 * @param {string} langCode - Language code ('tr', 'en', etc.)
 * @returns {Object} Object containing all event translations
 */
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
