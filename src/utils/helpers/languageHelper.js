const fs = require('fs');
const path = require('path');
const { QuickDB } = require('quick.db');
const db = new QuickDB();

const SUPPORTED_LANGS = {
  tr: { name: 'Türkçe', flag: '🇹🇷', code: 'tr' },
  en: { name: 'English', flag: '🇬🇧', code: 'en' },
  de: { name: 'Deutsch', flag: '🇩🇪', code: 'de' },
  fr: { name: 'Français', flag: '🇫🇷', code: 'fr' },
  es: { name: 'Español', flag: '🇪🇸', code: 'es' },
  ru: { name: 'Русский', flag: '🇷🇺', code: 'ru' },
  it: { name: 'Italiano', flag: '🇮🇹', code: 'it' },
  zh: { name: '中文', flag: '🇨🇳', code: 'zh' },
  ar: { name: 'العربية', flag: '🇸🇦', code: 'ar' },
};

const DEFAULT_LANG = 'en';
const LANG_DIR = path.join(__dirname, '../..', 'language');

// Ensure language directories exist
if (!fs.existsSync(LANG_DIR)) {
  fs.mkdirSync(LANG_DIR, { recursive: true });
}
Object.keys(SUPPORTED_LANGS).forEach((lang) => {
  const langPath = path.join(LANG_DIR, lang);
  if (!fs.existsSync(langPath)) {
    fs.mkdirSync(langPath, { recursive: true });
  }
});

/**
 * Get user's preferred language
 * @param {string} userId - Discord user ID
 * @returns {Promise<string>} Language code (default: 'en')
 */
async function getUserLang(userId) {
  const lang = await db.get(`user_lang_${userId}`);
  return lang && SUPPORTED_LANGS[lang] ? lang : DEFAULT_LANG;
}

/**
 * Set user's preferred language
 * @param {string} userId - Discord user ID
 * @param {string} lang - Language code
 * @returns {Promise<boolean>} Success status
 */
async function setUserLang(userId, lang) {
  if (!SUPPORTED_LANGS[lang]) return false;
  await db.set(`user_lang_${userId}`, lang);
  return true;
}

/**
 * Load language file for a command
 * @param {string} commandName - Command name
 * @param {string} lang - Language code
 * @returns {Object|null} Language data or null
 */
function loadCommandLang(commandName, lang) {
  const filePath = path.join(LANG_DIR, lang, `${commandName}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`Error loading language file ${filePath}:`, err);
    return null;
  }
}

/**
 * Get translated text with placeholder support
 * @param {string} userId - Discord user ID
 * @param {string} commandName - Command name
 * @param {string} key - Translation key
 * @param {Object} placeholders - Placeholder values {key: value}
 * @returns {Promise<string>} Translated text
 */
async function getLang(userId, commandName, key, placeholders = {}) {
  const userLang = await getUserLang(userId);

  // Try user's language
  let texts = loadCommandLang(commandName, userLang);
  let text = texts?.[key];

  // Fallback to English
  if (!text && userLang !== DEFAULT_LANG) {
    texts = loadCommandLang(commandName, DEFAULT_LANG);
    text = texts?.[key];
  }

  // Fallback to key itself
  if (!text) return `[${commandName}.${key}]`;

  // Replace placeholders
  Object.entries(placeholders).forEach(([k, v]) => {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  });

  return text;
}

/**
 * Get all texts for a command in user's language (no async needed for batch)
 * @param {string} lang - Language code
 * @param {string} commandName - Command name
 * @returns {Object} All translations for the command
 */
function getCommandLang(lang, commandName) {
  let texts = loadCommandLang(commandName, lang);

  // Fallback to English
  if (!texts) {
    texts = loadCommandLang(commandName, DEFAULT_LANG);
  }

  return texts || {};
}

/**
 * Format text with placeholders (sync version)
 * @param {string} text - Text with {placeholder} syntax
 * @param {Object} placeholders - Values to replace
 * @returns {string} Formatted text
 */
function formatText(text, placeholders = {}) {
  let result = text;
  Object.entries(placeholders).forEach(([k, v]) => {
    result = result.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  });
  return result;
}

module.exports = {
  SUPPORTED_LANGS,
  DEFAULT_LANG,
  getUserLang,
  setUserLang,
  getLang,
  getCommandLang,
  loadCommandLang,
  formatText,
};
