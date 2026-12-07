import { readFileSync } from 'fs';
import { join } from 'path';

// The nudge notification sound (issue bingle_ux_rn#180). The notify gateway names
// `bingle_nudge.caf` in the push payload, and iOS plays it only if the app
// bundles it: a Core Audio Format file of at most 30 seconds, built into the
// app target's resources. Otherwise iOS falls back to the default sound.

const ROOT = join(__dirname, '..');
const SOUND = 'bingle_nudge.caf';
const MAX_SECONDS = 30;

// Reads the sample rate and duration from a CAF file's `desc` and `data` chunks.
function cafInfo(buffer) {
  expect(buffer.toString('ascii', 0, 4)).toBe('caff');
  let offset = 8;
  let sampleRate;
  let bytesPerFrame;
  let dataBytes;
  while (offset + 12 <= buffer.length) {
    const type = buffer.toString('ascii', offset, offset + 4);
    const size = Number(buffer.readBigInt64BE(offset + 4));
    const body = offset + 12;
    if (type === 'desc') {
      sampleRate = buffer.readDoubleBE(body);
      bytesPerFrame = buffer.readUInt32BE(body + 16);
    } else if (type === 'data') {
      // 4 bytes of edit count, then the audio; -1 means "to the end of file".
      dataBytes = (size === -1 ? buffer.length - body : size) - 4;
    }
    if (size === -1) break;
    offset = body + size;
  }
  return { sampleRate, seconds: dataBytes / bytesPerFrame / sampleRate };
}

describe('nudge sound', () => {
  it('is a CAF file iOS can play as a notification sound', () => {
    const info = cafInfo(readFileSync(join(ROOT, 'ios/bingle_ux', SOUND)));
    expect(info.sampleRate).toBe(44100);
    expect(info.seconds).toBeGreaterThan(0);
    expect(info.seconds).toBeLessThanOrEqual(MAX_SECONDS);
  });

  it('is built into the app target resources', () => {
    const project = readFileSync(
      join(ROOT, 'ios/bingle_ux.xcodeproj/project.pbxproj'),
      'utf8',
    );
    expect(project).toContain(`path = bingle_ux/${SOUND};`);
    expect(project).toMatch(new RegExp(`/\\* ${SOUND} in Resources \\*/,`));
  });

  it('is the sound the sample push payload names', () => {
    const payload = JSON.parse(
      readFileSync(join(ROOT, 'ios/push_samples/nudge_sound.apns'), 'utf8'),
    );
    expect(payload.aps.sound).toBe(SOUND);
    expect(payload.type).toBe('nudge');
  });
});
