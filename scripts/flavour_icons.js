// A flavour's app icons (bingle_ux_rn#229), for scripts/select_network.sh:
//   - its own, from icons/ in the flavour directory: icons/ios and icons/android hold
//     the same files, of the same sizes, as the standard ones; or
//   - the standard icons with their background in its `icon_background` colour; or
//   - the standard icons, as they are.
// The first two are written where Xcode and Gradle pick them up, both gitignored:
// FlavourIcon in the asset catalog, and the Android build types' resources. The
// standard icons are never changed.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { rgb } = require('./flavour_theme');

const ROOT = path.join(__dirname, '..');
const CATALOG = 'ios/bingle_ux/Images.xcassets';
const IOS_ICONS = `${CATALOG}/AppIcon.appiconset`;
const ANDROID_RES = 'android/app/src/main/res';
const IOS_OUT = `${CATALOG}/FlavourIcon.appiconset`;
const ANDROID_OUT = 'android/app/flavour_icons/res';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const [INDEXED, TRUECOLOUR, TRUECOLOUR_ALPHA] = [3, 2, 6];
const CHANNELS = { [TRUECOLOUR]: 3, [TRUECOLOUR_ALPHA]: 4 };

const readPng = data => {
  if (!data.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const chunks = [];
  for (let at = 8; at + 12 <= data.length;) {
    const length = data.readUInt32BE(at);
    chunks.push({
      type: data.toString('latin1', at + 4, at + 8),
      data: data.subarray(at + 8, at + 8 + length),
    });
    at += 12 + length;
  }
  const header = chunks[0];
  if (header?.type !== 'IHDR') throw new Error('not a PNG');
  return {
    chunks,
    width: header.data.readUInt32BE(0),
    height: header.data.readUInt32BE(4),
    depth: header.data[8],
    colourType: header.data[9],
    interlaced: header.data[12] !== 0,
    transparent: chunks.some(({ type }) => type === 'tRNS'),
  };
};

const writePng = chunks =>
  Buffer.concat([
    SIGNATURE,
    ...chunks.map(({ type, data }) => {
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
      const out = Buffer.alloc(body.length + 8);
      out.writeUInt32BE(data.length, 0);
      body.copy(out, 4);
      out.writeUInt32BE(zlib.crc32(body), body.length + 4);
      return out;
    }),
  ]);

// The standard icons are a white mark on #007AFF, whose red is 0, so a pixel's red
// is how much of the mark covers it, antialiased edges included.
const recolourPixel = (pixels, at, background) => {
  const mark = pixels[at] / 255;
  for (let i = 0; i < 3; i++) {
    pixels[at + i] = Math.round(background[i] + (255 - background[i]) * mark);
  }
};

// Undo a PNG's row filters, giving its pixels.
const PAETH = 4;
const paeth = (left, up, corner) => {
  const estimate = left + up - corner;
  const fromLeft = Math.abs(estimate - left);
  const fromUp = Math.abs(estimate - up);
  const fromCorner = Math.abs(estimate - corner);
  if (fromLeft <= fromUp && fromLeft <= fromCorner) return left;
  return fromUp <= fromCorner ? up : corner;
};
const unfilter = (raw, width, height, channels) => {
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    if (filter > PAETH) throw new Error('unsupported PNG');
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= channels ? pixels[at - channels] : 0;
      const up = y > 0 ? pixels[at - stride] : 0;
      let predicted = 0;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = Math.floor((left + up) / 2);
      else if (filter === PAETH) {
        const corner =
          x >= channels && y > 0 ? pixels[at - stride - channels] : 0;
        predicted = paeth(left, up, corner);
      }
      pixels[at] = raw[start + 1 + x] + predicted;
    }
  }
  return pixels;
};

const recolour = (data, colour) => {
  const background = rgb(colour);
  const png = readPng(data);
  if (png.depth !== 8 || png.interlaced) throw new Error('unsupported PNG');
  if (png.colourType === INDEXED) {
    return writePng(
      png.chunks.map(({ type, data: body }) => {
        if (type !== 'PLTE') return { type, data: body };
        const palette = Buffer.from(body);
        for (let at = 0; at < palette.length; at += 3) {
          recolourPixel(palette, at, background);
        }
        return { type, data: palette };
      }),
    );
  }
  const channels = CHANNELS[png.colourType];
  if (channels === undefined) throw new Error('unsupported PNG');
  const { width, height } = png;
  const raw = zlib.inflateSync(
    Buffer.concat(
      png.chunks.filter(({ type }) => type === 'IDAT').map(c => c.data),
    ),
  );
  const pixels = unfilter(raw, width, height, channels);
  for (let at = 0; at < pixels.length; at += channels) {
    recolourPixel(pixels, at, background);
  }
  const stride = width * channels;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return writePng([
    png.chunks[0],
    { type: 'IDAT', data: zlib.deflateSync(rows) },
    { type: 'IEND', data: Buffer.alloc(0) },
  ]);
};

// The standard icons: where each is, in the checkout, in a flavour and once written.
const standardIcons = () => [
  ...fs
    .readdirSync(path.join(ROOT, IOS_ICONS))
    .filter(name => name.endsWith('.png'))
    .map(name => ({
      source: path.join(ROOT, IOS_ICONS, name),
      own: path.join('icons/ios', name),
      out: path.join(IOS_OUT, name),
      opaque: true,
    })),
  ...fs
    .readdirSync(path.join(ROOT, ANDROID_RES))
    .filter(dir => dir.startsWith('mipmap-'))
    .flatMap(dir =>
      fs.readdirSync(path.join(ROOT, ANDROID_RES, dir)).map(name => ({
        source: path.join(ROOT, ANDROID_RES, dir, name),
        own: path.join('icons/android', dir, name),
        out: path.join(ANDROID_OUT, dir, name),
        opaque: false,
      })),
    ),
];

const ownIcon = (flavourDir, { source, own, opaque }) => {
  const file = path.join(flavourDir, own);
  if (!fs.existsSync(file)) throw new Error(`${file} is missing`);
  const data = fs.readFileSync(file);
  let icon;
  try {
    icon = readPng(data);
  } catch (error) {
    throw new Error(`${file} is ${error.message}`);
  }
  const { width, height } = readPng(fs.readFileSync(source));
  if (icon.width !== width || icon.height !== height) {
    throw new Error(`${file} must be ${width}x${height}`);
  }
  // Apple refuses a transparent App Store icon.
  if (
    opaque &&
    width === 1024 &&
    (icon.transparent || icon.colourType === TRUECOLOUR_ALPHA)
  ) {
    throw new Error(`${file} must have no alpha channel`);
  }
  return data;
};

// Work out a flavour's icons, throwing on a bad one before anything is written.
// Returns the Xcode app icon's name, and a function that writes the icons.
const prepareIcons = (flavourDir, iconBackground) => {
  const hasOwn = fs.existsSync(path.join(flavourDir, 'icons'));
  if (hasOwn && iconBackground !== undefined) {
    throw new Error(
      `${flavourDir} has both icons/ and an icon_background; keep one`,
    );
  }
  let icons = [];
  if (hasOwn) {
    icons = standardIcons().map(icon => ({
      ...icon,
      data: ownIcon(flavourDir, icon),
    }));
  } else if (iconBackground !== undefined) {
    icons = standardIcons().map(icon => ({
      ...icon,
      data: recolour(fs.readFileSync(icon.source), iconBackground),
    }));
  }
  const write = projectDir => {
    // The last flavour's go first, so none of them is left behind.
    for (const dir of [IOS_OUT, ANDROID_OUT]) {
      fs.rmSync(path.join(projectDir, dir), { recursive: true, force: true });
    }
    if (icons.length === 0) return;
    for (const { out, data } of icons) {
      const file = path.join(projectDir, out);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
    }
    fs.copyFileSync(
      path.join(ROOT, IOS_ICONS, 'Contents.json'),
      path.join(projectDir, IOS_OUT, 'Contents.json'),
    );
  };
  return { name: icons.length === 0 ? 'AppIcon' : 'FlavourIcon', write };
};

module.exports = { prepareIcons, readPng, recolour };
