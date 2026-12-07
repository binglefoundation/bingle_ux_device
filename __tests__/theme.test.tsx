import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  ACCENT_COLOR,
  DEFAULT_ACCENT_COLOR,
  resolveAccentColor,
} from '../src/theme';

// The flavour's accent color in components (issue bingle_ux_rn#229).
describe('resolveAccentColor', () => {
  it('uses accent_color from the build config', () => {
    expect(resolveAccentColor({ accent_color: '#6B3FA0' })).toBe('#6b3fa0');
  });

  it.each([
    ['a missing key', {}],
    ['something that is not a color', { accent_color: 'purple' }],
    ['a longer value', { accent_color: '#6B3FA0FF' }],
    ['a non-string value', { accent_color: 6 }],
    ['a list', { accent_color: ['#6B3FA0'] }],
    ['a null config', null],
    ['a non-object config', '#6B3FA0'],
  ])('falls back to the standard accent for %s', (_label, config) => {
    expect(resolveAccentColor(config)).toBe(DEFAULT_ACCENT_COLOR);
  });

  it('is the standard accent in a build with none', () => {
    expect(ACCENT_COLOR).toBe('#32a87d');
  });
});

describe('a build with an accent', () => {
  afterEach(() => jest.dontMock('../application_build_config.json'));

  it('draws the icons in it', async () => {
    let Icons: typeof import('../src/components/Icons');
    jest.isolateModules(() => {
      jest.doMock('../application_build_config.json', () => ({
        accent_color: '#6B3FA0',
      }));
      Icons = require('../src/components/Icons');
    });
    const { AttachmentIcon, BackIcon, ComposeIcon, MenuIcon, SendIcon } =
      Icons!;
    const { ZapIcon, ShieldIcon, BingleIcon } = Icons!;
    for (const Icon of [
      AttachmentIcon,
      BackIcon,
      ComposeIcon,
      MenuIcon,
      SendIcon,
      ZapIcon,
      ShieldIcon,
      BingleIcon,
    ]) {
      let renderer: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(<Icon />);
      });
      const drawn = renderer!.root.findAll(
        ({ props }) => props.stroke === '#6b3fa0' || props.fill === '#6b3fa0',
      );
      expect([Icon.name, drawn.length > 0]).toEqual([Icon.name, true]);
    }
  });
});
