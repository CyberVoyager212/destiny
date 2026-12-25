function formatCurrency(amount, decimals = 1) {
  if (typeof amount !== 'number' || isNaN(amount)) {
    return '0';
  }

  const absAmount = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (absAmount >= 1_000_000_000_000) {
    const value = (absAmount / 1_000_000_000_000).toFixed(decimals);
    return `${sign}${value}T`;
  }

  if (absAmount >= 1_000_000_000) {
    const value = (absAmount / 1_000_000_000).toFixed(decimals);
    return `${sign}${value}MR`;
  }

  if (absAmount >= 1_000_000) {
    const value = (absAmount / 1_000_000).toFixed(decimals);
    return `${sign}${value}M`;
  }

  if (absAmount >= 1_000) {
    const value = (absAmount / 1_000).toFixed(decimals);
    return `${sign}${value}K`;
  }

  return `${sign}${absAmount.toLocaleString('en-US')}`;
}

function formatCurrencyDetailed(amount) {
  const short = formatCurrency(amount);
  const long = Math.abs(amount).toLocaleString('en-US');

  if (short.includes('K') || short.includes('M') || short.includes('T')) {
    return `${short} (${amount < 0 ? '-' : ''}${long})`;
  }

  return short;
}

function formatBalance(amount, emoji = '💰') {
  return `${formatCurrency(amount)} ${emoji}`;
}

module.exports = {
  formatCurrency,
  formatCurrencyDetailed,
  formatBalance,
};
