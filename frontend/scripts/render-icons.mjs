// Renders the Unidex launcher, adaptive, splash, and favicon PNGs from the source SVGs.
// Usage: node scripts/render-icons.mjs
import { copyFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const res = join(root, 'android/app/src/main/res');
const resources = join(root, 'resources');
const blue = { r: 30, g: 64, b: 175, alpha: 1 };

const mark = readFileSync(join(resources, 'icon.svg'));
const foreground = readFileSync(join(resources, 'icon-foreground.svg'));
const round = readFileSync(join(resources, 'icon-round.svg'));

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

async function png(svg, size) {
  return sharp(svg).resize(size, size).png().toBuffer();
}

for (const [density, size] of Object.entries(launcher)) {
  const dir = join(res, `mipmap-${density}`);
  await sharp(await png(mark, size)).toFile(join(dir, 'ic_launcher.png'));
  await sharp(await png(round, size)).toFile(join(dir, 'ic_launcher_round.png'));
}

for (const [density, size] of Object.entries(adaptive)) {
  await sharp(await png(foreground, size)).toFile(join(res, `mipmap-${density}`, 'ic_launcher_foreground.png'));
}

for (const [file, [width, height]] of Object.entries(splashes)) {
  const markSize = Math.round(Math.min(width, height) * 0.62);
  const glyph = await sharp(foreground).resize(markSize, markSize).png().toBuffer();
  await sharp({ create: { width, height, channels: 4, background: blue } })
    .composite([{ input: glyph, gravity: 'centre' }])
    .png()
    .toFile(join(res, file));
}

await sharp(await png(mark, 64)).toFile(join(root, 'public/favicon.png'));
copyFileSync(join(resources, 'icon.svg'), join(root, 'public/favicon.svg'));
console.log('Rendered Unidex icons and splashes.');
