/** Compute a customer-facing amount using the dealer's bid and ask. */
export function convertAmount(amount, from, to, rates) {
  const value = Number(amount);
  if (amount === '' || !Number.isFinite(value) || value < 0) return null;
  if (from === to) return value;
  const bid = from === 'NGN' ? 1 : rates.find(rate => rate.code === from)?.buy;
  const ask = to === 'NGN' ? 1 : rates.find(rate => rate.code === to)?.sell;
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) return null;
  return value * bid / ask;
}
