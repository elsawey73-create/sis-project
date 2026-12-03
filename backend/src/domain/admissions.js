function qualificationDecision({ score, minScore = 60, documents = [], requiredDocs = ['id', 'certificate'] } = {}) {
  const have = new Set(documents);
  const missing = requiredDocs.filter((kind) => !have.has(kind));
  if (score == null || Number.isNaN(Number(score)) || Number(score) < Number(minScore)) {
    return { ok: false, code: 'QUALIFICATION_FAILED', missing };
  }
  if (missing.length) return { ok: false, code: 'DOCUMENTS_MISSING', missing };
  return { ok: true, code: null, missing: [] };
}

function nextStudentCode(year, existingCodes = []) {
  const prefix = String(year);
  let max = 0;
  for (const code of existingCodes) {
    const text = String(code || '');
    if (!text.startsWith(prefix)) continue;
    const suffix = Number(text.slice(prefix.length));
    if (Number.isFinite(suffix) && suffix > max) max = suffix;
  }
  return prefix + String(max + 1).padStart(4, '0');
}

module.exports = { qualificationDecision, nextStudentCode };
