function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function priceInvoice({ credits = 0, plan, scholarships = [] }) {
  if (!plan) return { gross: 0, discount: 0, net: 0 };
  const gross = plan.mode === 'flat'
    ? round2(plan.amount)
    : round2(Number(credits) * Number(plan.amount));
  let discount = 0;
  for (const item of scholarships) {
    if (item.active === false || item.active === 0) continue;
    discount += item.kind === 'percent' ? gross * Number(item.value) / 100 : Number(item.value);
  }
  discount = Math.min(gross, round2(discount));
  return { gross, discount, net: round2(gross - discount) };
}

function ledgerHold({ net = 0, paid = 0, threshold = 0, blockRegistration = true, hideResults = false }) {
  const balance = round2(Number(net) - Number(paid));
  const blocked = balance > Number(threshold) && blockRegistration !== false;
  return {
    balance,
    blocksRegistration: blocked,
    hidesResults: blocked && !!hideResults,
  };
}

module.exports = { priceInvoice, ledgerHold, round2 };
