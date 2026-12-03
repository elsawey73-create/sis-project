const { detectIntent, fuzzyHit, isArabic, normalizeText, tokensOf } = require('./rules');

const COMMAND = /at risk|atrisk|attendance summary|my courses|pending registr|warning|show my|خطر|معرض|حضور|غياب|تسجيل|انذار|إنذار/;

function extractLookupQuery(message) {
  const raw = String(message || '').trim();
  if (!raw) return null;
  const compact = raw.replace(/\s+/g, '');
  if (/^\d{4,16}$/.test(compact)) return compact;
  const detected = detectIntent(raw);
  if (['greeting', 'thanks', 'help'].includes(detected.intent)) return null;
  const text = normalizeText(raw);
  const asks = /بيانات|بيان|طالب|هات|جيب|ابحث|دور|profile|record|lookup|find student|student named/.test(`${raw} ${text}`);
  if (COMMAND.test(text) && !asks) return null;
  const latin = raw.match(/[A-Za-z][A-Za-z.'’-]*(?:\s+[A-Za-z][A-Za-z.'’-]*){0,6}/);
  if (latin) {
    const name = latin[0].trim();
    const words = name.split(/\s+/);
    const lead = words[0].toLowerCase();
    if (['show', 'list', 'my', 'the', 'at', 'what', 'which', 'pending'].includes(lead) && !asks) return null;
    if (asks || (words.length >= 2 && normalizeText(raw) === normalizeText(name))) return name;
  }
  if (!asks && !isArabic(raw)) return null;
  if (COMMAND.test(text)) return null;
  let stripped = text;
  for (const word of ['هاتلي', 'هاتلى', 'هات', 'جيبلي', 'جيب', 'بياناته', 'بيانات', 'بيان', 'الطالب', 'طالب', 'عن', 'ابحث', 'دور', 'لو سمحت', 'من فضلك', 'عايز', 'عاوز', 'اعرضلي', 'اعرض', 'بتاع', 'اسمه', 'اسم']) {
    stripped = stripped.replace(new RegExp(normalizeText(word), 'g'), ' ');
  }
  stripped = stripped.replace(/\s+/g, ' ').trim();
  const tokens = stripped.split(' ').filter((token) => token.length >= 2);
  if (tokens.length >= 2) return stripped;
  return null;
}

function tokenScore(queryToken, nameTokens) {
  let best = 0;
  for (const token of nameTokens) {
    if (token === queryToken) best = Math.max(best, 1);
    else if (token.includes(queryToken) && queryToken.length >= 3) best = Math.max(best, 0.85);
    else best = Math.max(best, fuzzyHit(queryToken, token));
  }
  return best;
}

function scoreName(query, row) {
  const compact = String(query || '').replace(/\s+/g, '');
  const code = String(row.student_code || '');
  const id = String(row.id || '');
  if (/^\d{3,}$/.test(compact)) {
    if (code === compact || id === compact) return 1;
    if (compact.length >= 5 && code.endsWith(compact)) return 0.8;
    return 0;
  }
  const qTokens = tokensOf(query).filter((token) => token.length >= 2);
  if (!qTokens.length) return 0;
  let best = 0;
  for (const label of [row.full_name_en, row.full_name_ar]) {
    const target = normalizeText(label);
    if (!target) continue;
    const queryText = normalizeText(query);
    if (target === queryText) best = Math.max(best, 1);
    else if (target.includes(queryText) && queryText.length >= 4) best = Math.max(best, 0.93);
    const nameTokens = tokensOf(label).filter((token) => token.length >= 2);
    const hit = qTokens.reduce((sum, token) => sum + tokenScore(token, nameTokens), 0) / qTokens.length;
    best = Math.max(best, hit);
  }
  return best;
}

function rankStudents(query, rows) {
  return (rows || [])
    .map((row) => ({ row, score: scoreName(query, row) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || String(a.row.student_code).localeCompare(String(b.row.student_code)));
}

function decideMatch(ranked) {
  const hits = ranked.filter((item) => item.score >= 0.72);
  if (!hits.length) return { kind: 'none', rows: [] };
  const second = hits[1] ? hits[1].score : 0;
  if (hits.length === 1 || hits[0].score - second >= 0.12) return { kind: 'one', row: hits[0].row };
  return { kind: 'many', rows: hits.slice(0, 8).map((item) => item.row) };
}

module.exports = { extractLookupQuery, rankStudents, decideMatch, scoreName };
