/**
 * Para miktarını okunabilir formata çevirir
 * Örnek: 123600000 → 124M
 * @param {number} amount - Para miktarı
 * @param {number} decimals - Ondalık basamak sayısı (varsayılan: 1)
 * @returns {string} Formatlanmış para miktarı
 */
function formatCurrency(amount, decimals = 1) {
  if (typeof amount !== 'number' || isNaN(amount)) {
    return '0';
  }

  const absAmount = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  // Trilyon (1,000,000,000,000+)
  if (absAmount >= 1_000_000_000_000) {
    const value = (absAmount / 1_000_000_000_000).toFixed(decimals);
    return `${sign}${value}T`;
  }
  
  // Milyar (1,000,000,000+)
  if (absAmount >= 1_000_000_000) {
    const value = (absAmount / 1_000_000_000).toFixed(decimals);
    return `${sign}${value}MR`;
  }
  
  // Milyon (1,000,000+)
  if (absAmount >= 1_000_000) {
    const value = (absAmount / 1_000_000).toFixed(decimals);
    return `${sign}${value}M`;
  }
  
  // Bin (1,000+)
  if (absAmount >= 1_000) {
    const value = (absAmount / 1_000).toFixed(decimals);
    return `${sign}${value}K`;
  }
  
  // 1000'den küçük sayılar
  return `${sign}${absAmount.toLocaleString('en-US')}`;
}

/**
 * Detaylı format - hem kısa hem uzun gösterim
 * Örnek: "124M (123,600,000)"
 * @param {number} amount - Para miktarı
 * @returns {string} Detaylı formatlanmış para
 */
function formatCurrencyDetailed(amount) {
  const short = formatCurrency(amount);
  const long = Math.abs(amount).toLocaleString('en-US');
  
  if (short.includes('K') || short.includes('M') || short.includes('T')) {
    return `${short} (${amount < 0 ? '-' : ''}${long})`;
  }
  
  return short;
}

/**
 * Bakiye formatı - emoji ile birlikte
 * @param {number} amount - Para miktarı
 * @param {string} emoji - Para emojisi (varsayılan: 💰)
 * @returns {string} Emoji ile formatlanmış bakiye
 */
function formatBalance(amount, emoji = '💰') {
  return `${formatCurrency(amount)} ${emoji}`;
}

module.exports = {
  formatCurrency,
  formatCurrencyDetailed,
  formatBalance,
};
