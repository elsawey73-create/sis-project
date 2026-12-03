// Warning and deprivation are separate thresholds. Deprivation wins over a warning.

function deprivation({ attended = 0, total = 0, warnPct = 15, deprivePct = 25 } = {}) {
  const sessions = Number(total) || 0;
  const present = Number(attended) || 0;
  const absent = Math.max(0, sessions - present);
  const absentPct = sessions ? Math.round((absent / sessions) * 1000) / 10 : 0;
  const deprived = sessions > 0 && absentPct >= Number(deprivePct);
  const warning = sessions > 0 && !deprived && absentPct >= Number(warnPct);
  return {
    absent,
    absentPct,
    attended: present,
    total: sessions,
    warning,
    deprived,
    warnPct: Number(warnPct),
    deprivePct: Number(deprivePct),
  };
}

module.exports = { deprivation };
