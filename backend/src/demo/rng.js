// Deterministic generator. The same SEED and SIZE always rebuild the same rows.

function hashSeed(input) {
  const text = String(input == null || input === '' ? '20261202' : input);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function rng() {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createRng(seedText) {
  const seed = hashSeed(seedText);
  const rng = mulberry32(seed);
  return {
    seed,
    next: rng,
    int(min, max) {
      return min + Math.floor(rng() * (max - min + 1));
    },
    pick(list) {
      return list[Math.floor(rng() * list.length)];
    },
    chance(probability) {
      return rng() < probability;
    },
    shuffle(list) {
      const copy = list.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    },
  };
}

module.exports = { hashSeed, createRng };
