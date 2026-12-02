// Renders ACU launcher, adaptive, splash, and favicon PNGs from the crest and wordmark.
// Usage: node scripts/render-icons.mjs
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const res = join(root, 'android/app/src/main/res');
const navy = { r: 11, g: 31, b: 69, alpha: 1 };
const clear = { r: 0, g: 0, b: 0, alpha: 0 };
const crest = join(root, 'resources/crest.png');
const logo = join(root, 'resources/logo.png');

const launcher = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const adaptive = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
const splashes = {
  'drawable/splash.png': [480, 320],
  'drawable-land-mdpi/splash.png': [480, 320],
  'drawable-land-hdpi/splash.png': [800, 480],
  'drawable-land-xhdpi/splash.png': [1280, 720],
  'drawable-land-xxhdpi/splash.png': [1600, 960],
  'drawable-land-xxxhdpi/splash.png': [1920, 1280],
  'drawable-port-mdpi/splash.png': [320, 480],
  'drawable-port-hdpi/splash.png': [480, 800],
  'drawable-port-xhdpi/splash.png': [720, 1280],
  'drawable-port-xxhdpi/splash.png': [960, 1600],
  'drawable-port-xxxhdpi/splash.png': [1280, 1920],
};

async function square(file, size, padding, background) {
  const inner = Math.round(size * (1 - padding * 2));
  const glyph = await sharp(file).resize(inner, inner, { fit: 'contain', background: clear }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: glyph, gravity: 'centre' }])
    .png()
    .toBuffer();
}

for (const [density, size] of Object.entries(launcher)) {
  const dir = join(res, `mipmap-${density}`);
  mkdirSync(dir, { recursive: true });
  await sharp(await square(crest, size, 0.08, navy)).toFile(join(dir, 'ic_launcher.png'));
  await sharp(await square(crest, size, 0.08, navy)).toFile(join(dir, 'ic_launcher_round.png'));
}

for (const [density, size] of Object.entries(adaptive)) {
  const dir = join(res, `mipmap-${density}`);
  mkdirSync(dir, { recursive: true });
  await sharp(await square(crest, size, 0.18, clear)).toFile(join(dir, 'ic_launcher_foreground.png'));
}

for (const [file, [width, height]] of Object.entries(splashes)) {
  const mark = Math.round(Math.min(width, height) * 0.72);
  const glyph = await sharp(logo).resize(mark, mark, { fit: 'contain', background: clear }).png().toBuffer();
  await sharp({ create: { width, height, channels: 4, background: navy } })
    .composite([{ input: glyph, gravity: 'centre' }])
    .png()
    .toFile(join(res, file));
}

await sharp(await square(crest, 64, 0.06, clear)).toFile(join(root, 'public/favicon.png'));
console.log('Rendered ACU icons and splashes.');
