// User text inside LIKE. Escape the wildcard characters so a search cannot
// widen itself with % or _.
function likeContains(value) {
  const text = String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
  return `%${text}%`;
}

module.exports = { likeContains };
