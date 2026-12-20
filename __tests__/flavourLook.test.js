import { Buffer } from 'buffer';
import { execFileSync } from 'child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join, relative } from 'path';
import zlib from 'zlib';

// A flavour's app icons and colours (issue bingle_ux_rn#229).

const { contrast, themeError } = require('../scripts/flavour_theme');
const { readPng, recolour } = require('../scripts/flavour_icons');

const ROOT = join(__dirname, '..');
const LOCKED = join(ROOT, '__fixtures__/flavours/locked');
const IOS = 'ios/bingle_ux/Images.xcassets/AppIcon.appiconset';
const IOS_OUT = 'ios/bingle_ux/Images.xcassets/FlavourIcon.appiconset';
const ANDROID = 'android/app/src/main/res';
const ANDROID_OUT = 'android/app/flavour_icons/res';

const list = dir =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
const iosIcons = list(join(ROOT, IOS)).filter(name => name.endsWith('.png'));
const androidIcons = list(join(ROOT, ANDROID)).filter(name =>
  name.startsWith('mipmap-'),
);

const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), 'look-'));
  for (const name of ['nodely_staging_testnet_node.json', 'package.json']) {
    copyFileSync(join(ROOT, name), join(dir, name));
  }
  mkdirSync(join(dir, 'android/app/src/main/assets'), { recursive: true });
  return dir;
};
const flavour = (fields = {}) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'flavour-')), 'my_app');
  cpSync(LOCKED, dir, { recursive: true });
  const file = join(dir, 'flavour.json');
  writeFileSync(
    file,
    JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...fields }),
  );
  return dir;
};
const select = (dir, name) =>
  execFileSync(
    'bash',
    [
      '-c',
      'source "$0" && select_network testnet "$1" "$2"',
      join(ROOT, 'scripts/select_network.sh'),
      dir,
      name,
    ],
    { encoding: 'utf8', stdio: 'pipe' },
  );
const appIcon = dir =>
  readFileSync(join(dir, 'ios/BuildFlavour.generated.xcconfig'), 'utf8').match(
    /^BINGLE_APP_ICON = (.*)$/m,
  )[1];

describe('colours', () => {
  it.each([
    [{}],
    [{ icon_background: '#6B3FA0' }],
    [{ text_color: '#2b1a47', background_color: '#F5F0FB' }],
  ])('accepts %j', config => expect(themeError(config)).toBeNull());

  it.each([
    [{ icon_background: 'purple' }, /icon_background is not a colour/],
    [{ text_color: '#333' }, /text_color is not a colour/],
    [{ background_color: '#f5f0fb; x' }, /background_color is not a colour/],
    [{ accent_color: 'green' }, /accent_color is not a colour/],
    [{ accent_color: '#32a87d' }, /accent_color is too light against #fff/],
    [{ accent_color: '#747474' }, /accent_color is too light against #f2f2f7/],
    [
      { accent_color: '#6b6b6b', background_color: '#e0e8ff' },
      /accent_color is too light against #e0e8ff/,
    ],
    [{ background_color: null }, /background_color is not a colour/],
    [{ text_color: 1 }, /text_color is not a colour/],
    [{ icon_background: '#ffff00' }, /icon_background is too light/],
    [{ background_color: '#000000' }, /background_color is too dark/],
    [{ background_color: '#cccccc' }, /background_color is too dark/],
    [{ text_color: '#ffffff' }, /text_color is too light/],
    // Readable on white, but not in a sent message.
    [{ text_color: '#6e6e6e' }, /text_color is too light to read on #c3e3c8/],
  ])('refuses %j', (config, message) => {
    expect(themeError(config)).toMatch(message);
  });

  it('measures contrast as the Web Content Accessibility Guidelines do', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it('stops a bad colour before anything is written', () => {
    const dir = scratch();
    expect(() => select(dir, flavour({ text_color: '#ffffff' }))).toThrow(
      /text_color is too light .*flavour\.json/,
    );
    expect(existsSync(join(dir, 'application_build_config.json'))).toBe(false);
  });

  // The app's own stylesheets, as Metro's transformer compiles them.
  const compile = fields => {
    const dir = scratch();
    for (const name of ['src', 'scripts', 'sassTransformer.js']) {
      cpSync(join(ROOT, name), join(dir, name), { recursive: true });
    }
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
    if (fields) select(dir, flavour(fields));
    const output = execFileSync(
      'node',
      [
        '-e',
        `const fs = require('fs'), path = require('path');
         const upstream = require('@react-native/metro-babel-transformer');
         upstream.transform = ({ src }) => src;
         const { transform, getCacheKey } = require('./sassTransformer');
         (async () => {
           const styles = {};
           for (const name of fs.readdirSync('src', { recursive: true })) {
             if (!name.endsWith('.scss') || name.includes('_variables')) continue;
             const filename = path.resolve('src', name);
             const src = fs.readFileSync(filename, 'utf8');
             const code = await transform({ src, filename, options: { platform: 'ios' } });
             styles[name] = JSON.parse(code.replace('module.exports = ', ''));
           }
           console.log(JSON.stringify({ styles, key: getCacheKey() }));
         })();`,
      ],
      { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return JSON.parse(output);
  };
  const standard = compile({});
  const themed = compile({
    text_color: '#2B1A47',
    background_color: '#F5F0FB',
    accent_color: '#6B3FA0',
  });
  const styles = ({ styles: files }) =>
    Object.entries(files).flatMap(([file, rules]) =>
      Object.entries(rules).map(([name, rule]) => [`${file} ${name}`, rule]),
    );

  it('are the standard ones with no colours, or no flavour selected', () => {
    expect(compile(null)).toEqual(standard);
    expect(standard.styles['screens/ChatScreen.scss'].sentText.color).toBe(
      '#000000',
    );
    expect(
      standard.styles['screens/ChatScreen.scss'].container.backgroundColor,
    ).toBe('#ffffff');
    expect(
      standard.styles['screens/ChatScreen.scss'].headerName,
    ).not.toHaveProperty('color');
  });

  it('are on every screen, and the text with no colour of its own', () => {
    for (const [name, rule] of styles(themed)) {
      if (/container$/i.test(name) && rule.flex === 1 && rule.backgroundColor) {
        expect([name, rule.backgroundColor]).toEqual([
          name,
          expect.stringMatching(/#f5f0fb|#f9f9f9|#ffffff/),
        ]);
      }
      // A message's text gets its colour from sentText or receivedText.
      if (
        (rule.fontSize || rule.fontWeight) &&
        name !== 'screens/ChatScreen.scss messageText'
      ) {
        expect([name, rule.color]).toEqual([name, expect.any(String)]);
      }
      expect([name, rule.color]).not.toEqual([
        name,
        expect.stringMatching(/^#(000|000000|333|333333)$/),
      ]);
    }
    const screens = Object.entries(themed.styles).filter(([, rules]) =>
      Object.values(rules).some(rule => rule.backgroundColor === '#f5f0fb'),
    );
    expect(screens.map(([file]) => file).sort()).toEqual([
      'components/AppMenu.scss',
      'components/MessageActionSheet.scss',
      'screens/AboutScreen.scss',
      'screens/ActivationScreen.scss',
      'screens/AgeCheckScreen.scss',
      'screens/BlockchainErrorScreen.scss',
      'screens/ChatScreen.scss',
      'screens/ConversationListScreen.scss',
      'screens/DeleteAccountScreen.scss',
      'screens/ErrorScreen.scss',
      'screens/KeyStorage.scss',
      'screens/NewMessageScreen.scss',
      'screens/ReportScreen.scss',
      'screens/SettingsScreen.scss',
      'screens/TermsScreen.scss',
      'screens/UpgradeRequiredScreen.scss',
      'screens/onboarding/Onboarding.scss',
      'styles/App.scss',
    ]);
    const app = themed.styles['styles/App.scss'];
    expect(app.loadingContainerDark.backgroundColor).toBe('#f5f0fb');
    expect(app.loadingContainerLight.backgroundColor).toBe('#f5f0fb');
  });

  it('put the accent wherever the standard one was, and nowhere else', () => {
    const accented = ({ styles: files }, colour) =>
      Object.entries(files).flatMap(([file, rules]) =>
        Object.entries(rules).flatMap(([name, rule]) =>
          Object.keys(rule)
            .filter(key => rule[key] === colour)
            .map(key => `${file} ${name} ${key}`),
        ),
      );
    const places = accented(standard, '#32a87d');
    expect(places.length).toBeGreaterThan(20);
    expect(accented(themed, '#6b3fa0')).toEqual(places);
    expect(accented(themed, '#32a87d')).toEqual([]);
  });

  // Only theme.ts and _variables.scss may name it, so no other place misses it.
  it('leave the standard accent written down in two places', () => {
    const files = [
      'App.tsx',
      ...list(join(ROOT, 'src')).map(name => `src/${name}`),
    ].filter(name => /32a87d/i.test(readFileSync(join(ROOT, name), 'utf8')));
    expect(files).toEqual(['src/styles/_variables.scss', 'src/theme.ts']);
  });

  it("are part of Metro's cache key", () => {
    expect(themed.key).not.toBe(standard.key);
    expect(compile({}).key).toBe(standard.key);
  });

  it('are compared with the ones a running Metro started with', () => {
    const same = (dir, started) => {
      mkdirSync(join(dir, 'tmp'), { recursive: true });
      if (started !== null) {
        writeFileSync(join(dir, 'tmp/metro-style-theme'), `${started}\n`);
      }
      return execFileSync(
        'bash',
        [
          '-c',
          'source "$1/scripts/metro_status.sh"; metro_has_theme "$1" && echo yes || echo no',
          '_',
          dir,
        ],
        { encoding: 'utf8' },
      ).trim();
    };
    const project = fields => {
      const dir = scratch();
      cpSync(join(ROOT, 'scripts'), join(dir, 'scripts'), { recursive: true });
      select(dir, flavour(fields));
      return dir;
    };
    const plain = project({});
    const coloured = project({ text_color: '#2B1A47' });
    expect(same(plain, null)).toBe('yes');
    expect(same(coloured, null)).toBe('no');
    expect(same(coloured, '{}')).toBe('no');
    expect(same(coloured, '{"text_color":"#2b1a47"}')).toBe('yes');
    expect(same(plain, '{"text_color":"#2b1a47"}')).toBe('no');
  });
});

describe('app icons', () => {
  // A pixel's colour, decoded separately from the code under test.
  const pixel = (data, x, y) => {
    const png = readPng(data);
    const palette = png.chunks.find(({ type }) => type === 'PLTE')?.data;
    const channels = { 2: 3, 3: 1, 6: 4 }[png.colourType];
    const raw = zlib.inflateSync(
      Buffer.concat(
        png.chunks.filter(({ type }) => type === 'IDAT').map(c => c.data),
      ),
    );
    const stride = png.width * channels;
    let above = Buffer.alloc(stride);
    let row = above;
    for (let r = 0; r <= y; r++) {
      const start = r * (stride + 1);
      row = Buffer.from(raw.subarray(start + 1, start + 1 + stride));
      for (let i = 0; i < stride; i++) {
        const a = i < channels ? 0 : row[i - channels];
        const b = above[i];
        const c = i < channels ? 0 : above[i - channels];
        const p = a + b - c;
        const [pa, pb, pc] = [a, b, c].map(v => Math.abs(p - v));
        const add = [
          0,
          a,
          b,
          Math.floor((a + b) / 2),
          pa <= pb && pa <= pc ? a : pb <= pc ? b : c,
        ][raw[start]];
        row[i] = (row[i] + add) % 256;
      }
      above = row;
    }
    const at = x * channels;
    return palette
      ? [...palette.subarray(row[at] * 3, row[at] * 3 + 3)]
      : [...row.subarray(at, at + 3)];
  };

  it('are the standard ones for a flavour with neither icons nor a colour', () => {
    const dir = scratch();
    select(dir, flavour());
    expect(appIcon(dir)).toBe('AppIcon');
    expect(existsSync(join(dir, IOS_OUT))).toBe(false);
    expect(existsSync(join(dir, ANDROID_OUT))).toBe(false);
  });

  it("have the flavour's background, at every size, with the mark unchanged", () => {
    const dir = scratch();
    select(dir, flavour({ icon_background: '#6B3FA0' }));
    expect(appIcon(dir)).toBe('FlavourIcon');
    expect(list(join(dir, IOS_OUT))).toEqual(list(join(ROOT, IOS)));
    expect(list(join(dir, ANDROID_OUT))).toEqual(androidIcons);
    for (const [names, from, to] of [
      [iosIcons, IOS, IOS_OUT],
      [androidIcons, ANDROID, ANDROID_OUT],
    ]) {
      for (const name of names) {
        const before = readFileSync(join(ROOT, from, name));
        const after = readFileSync(join(dir, to, name));
        const { width, height, colourType } = readPng(after);
        expect([name, width, height, colourType]).toEqual([
          name,
          readPng(before).width,
          readPng(before).height,
          readPng(before).colourType,
        ]);
        const edge = pixel(after, Math.floor(width / 2), 1);
        edge.forEach((value, i) =>
          expect([name, Math.abs(value - [0x6b, 0x3f, 0xa0][i]) <= 3]).toEqual([
            name,
            true,
          ]),
        );
      }
    }
    // The bar of the mark.
    const large = readFileSync(join(dir, IOS_OUT, 'icon-1024.png'));
    expect(Math.min(...pixel(large, 341, 512))).toBeGreaterThanOrEqual(250);
    expect(readPng(large).transparent).toBe(false);
  });

  // Every row filter, as the standard icons may not use them all.
  it('recolours whatever filter a row uses', () => {
    const [width, height, channels] = [16, 10, 3];
    // Varied enough that each filter predicts from every neighbour.
    const value = (x, y, i) =>
      (x * x * 37 + y * 91 + x * y * 53 + i * 29) % 256;
    const pixels = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_x, x) =>
        [0, 1, 2].map(i => value(x, y, i)),
      ).flat(),
    );
    const raw = pixels.flatMap((row, y) => [
      y % 5,
      ...row.map((byte, i) => {
        const a = i < channels ? 0 : row[i - channels];
        const b = y === 0 ? 0 : pixels[y - 1][i];
        const c = y === 0 || i < channels ? 0 : pixels[y - 1][i - channels];
        const p = a + b - c;
        const [pa, pb, pc] = [a, b, c].map(v => Math.abs(p - v));
        const predicted = [
          0,
          a,
          b,
          Math.floor((a + b) / 2),
          pa <= pb && pa <= pc ? a : pb <= pc ? b : c,
        ][y % 5];
        return (byte - predicted + 256) % 256;
      }),
    ]);
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type), data]);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(zlib.crc32(body));
      return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.from([
      0,
      0,
      0,
      width,
      0,
      0,
      0,
      height,
      8,
      2,
      0,
      0,
      0,
    ]);
    const out = recolour(
      Buffer.concat([
        Buffer.from('89504e470d0a1a0a', 'hex'),
        chunk('IHDR', header),
        chunk('IDAT', zlib.deflateSync(Buffer.from(raw))),
        chunk('IEND', Buffer.alloc(0)),
      ]),
      '#102030',
    );
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const mark = value(x, y, 0) / 255;
        expect([x, y, pixel(out, x, y)]).toEqual([
          x,
          y,
          [0x10, 0x20, 0x30].map(c => Math.round(c + (255 - c) * mark)),
        ]);
      }
    }
  });

  it('do not outlive their flavour', () => {
    const dir = scratch();
    select(dir, flavour({ icon_background: '#6B3FA0' }));
    select(dir, flavour());
    expect(appIcon(dir)).toBe('AppIcon');
    expect(existsSync(join(dir, IOS_OUT))).toBe(false);
    expect(existsSync(join(dir, ANDROID_OUT))).toBe(false);
  });

  const withIcons = (fields = {}) => {
    const dir = flavour(fields);
    const copy = (names, from, to) => {
      for (const name of names) {
        mkdirSync(dirname(join(dir, to, name)), { recursive: true });
        writeFileSync(
          join(dir, to, name),
          recolour(readFileSync(join(ROOT, from, name)), '#006644'),
        );
      }
    };
    copy(iosIcons, IOS, 'icons/ios');
    copy(androidIcons, ANDROID, 'icons/android');
    return dir;
  };

  it("are the flavour's own when it has them", () => {
    const dir = scratch();
    const own = withIcons();
    select(dir, own);
    expect(appIcon(dir)).toBe('FlavourIcon');
    for (const name of iosIcons) {
      expect(
        readFileSync(join(dir, IOS_OUT, name)).equals(
          readFileSync(join(own, 'icons/ios', name)),
        ),
      ).toBe(true);
    }
    for (const name of androidIcons) {
      expect(
        readFileSync(join(dir, ANDROID_OUT, name)).equals(
          readFileSync(join(own, 'icons/android', name)),
        ),
      ).toBe(true);
    }
  });

  it.each([
    [
      'a missing one',
      dir => rmSync(join(dir, 'icons/ios/icon-60@3x.png')),
      /icon-60@3x\.png is missing/,
    ],
    [
      'one of the wrong size',
      dir =>
        copyFileSync(
          join(dir, 'icons/ios/icon-60@2x.png'),
          join(dir, 'icons/ios/icon-60@3x.png'),
        ),
      /icon-60@3x\.png must be 180x180/,
    ],
    [
      'one of the wrong width alone',
      dir => {
        const file = join(dir, 'icons/ios/icon-60@3x.png');
        const data = readFileSync(file);
        data.writeUInt32BE(90, 16);
        writeFileSync(file, data);
      },
      /icon-60@3x\.png must be 180x180/,
    ],
    [
      'one of the wrong height alone',
      dir => {
        const file = join(dir, 'icons/ios/icon-60@3x.png');
        const data = readFileSync(file);
        data.writeUInt32BE(90, 20);
        writeFileSync(file, data);
      },
      /icon-60@3x\.png must be 180x180/,
    ],
    [
      'one that is not a PNG',
      dir => writeFileSync(join(dir, 'icons/ios/icon-60@3x.png'), 'x'),
      /icon-60@3x\.png is not a PNG/,
    ],
    [
      'an App Store one with an alpha channel',
      dir => {
        const file = join(dir, 'icons/ios/icon-1024.png');
        const data = readFileSync(file);
        data[25] = 6;
        writeFileSync(file, data);
      },
      /icon-1024\.png must have no alpha/,
    ],
    [
      'an icon_background too',
      dir => {
        const file = join(dir, 'flavour.json');
        const config = JSON.parse(readFileSync(file, 'utf8'));
        writeFileSync(
          file,
          JSON.stringify({ ...config, icon_background: '#6B3FA0' }),
        );
      },
      /both icons\/ and an icon_background/,
    ],
  ])(
    'are refused with %s, keeping the last ones',
    (_label, change, message) => {
      const dir = scratch();
      select(dir, flavour({ icon_background: '#6B3FA0' }));
      const before = list(join(dir, IOS_OUT));
      const own = withIcons();
      change(own);
      expect(() => select(dir, own)).toThrow(message);
      expect(list(join(dir, IOS_OUT))).toEqual(before);
      expect(appIcon(dir)).toBe('FlavourIcon');
    },
  );

  it('reach Xcode and Gradle, and stay out of git', () => {
    const text = name => readFileSync(join(ROOT, name), 'utf8');
    expect(text('ios/BuildFlavour.xcconfig')).toContain(
      'BINGLE_APP_ICON = AppIcon\n',
    );
    expect(
      text('ios/bingle_ux.xcodeproj/project.pbxproj').match(
        /ASSETCATALOG_COMPILER_APPICON_NAME = [^;]*;/g,
      ),
    ).toEqual(
      Array(2).fill(
        'ASSETCATALOG_COMPILER_APPICON_NAME = "$(BINGLE_APP_ICON)";',
      ),
    );
    expect(
      text('android/app/build.gradle').match(
        /(debug|release) \{\s*res\.srcDir\("flavour_icons\/res"\)/g,
      ),
    ).toHaveLength(2);
    for (const out of [IOS_OUT, ANDROID_OUT]) {
      expect(
        execFileSync('git', ['-C', ROOT, 'check-ignore', `${out}/x.png`], {
          encoding: 'utf8',
        }),
      ).toContain(out);
    }
  });

  it('tell the generic flavour apart', () => {
    const generic = JSON.parse(
      readFileSync(join(ROOT, 'flavours/generic/flavour.json'), 'utf8'),
    );
    for (const key of [
      'icon_background',
      'text_color',
      'background_color',
      'accent_color',
    ]) {
      expect([key, generic[key]]).toEqual([
        key,
        expect.stringMatching(/^#[0-9A-F]{6}$/),
      ]);
    }
    expect(themeError(generic)).toBeNull();
  });
});
