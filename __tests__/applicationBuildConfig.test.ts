// Loading + validating the bundled buildConfig (notify gateway) config. Verifies the
// iOS bundle read path, snake_case -> camelCase mapping, the notify/store-and-
// forward policy parsing (bingle_ux_rn#52), the legacy notify_on_giveup fallback, and the
// dormant fallback when the config is missing/unreadable. See
// src/api/applicationBuildConfig.ts.

describe('application build config loader', () => {
  const setup = (opts: { readFile: (p: string) => Promise<string> }) => {
    jest.resetModules();
    jest.doMock('react-native', () => ({ Platform: { OS: 'ios' } }));
    jest.doMock('react-native-fs', () => ({
      MainBundlePath: '/bundle',
      DocumentDirectoryPath: '/doc',
      readFile: jest.fn(opts.readFile),
      copyFileAssets: jest.fn(async () => undefined),
    }));
    return require('../src/api/applicationBuildConfig');
  };

  it('parses the bundled application_build_config.json into a typed config', async () => {
    const { loadApplicationBuildConfig } = setup({
      readFile: async (p: string) => {
        expect(p).toBe('/bundle/application_build_config.json');
        return JSON.stringify({
          notify_gateway_url: 'https://gw.example/dev',
          env: 'production',
          notify_policy: 'DefaultOn',
          store_and_forward_policy: 'On',
          store_and_forward_poll_interval_secs: 600,
          content_filter_policy: 'DefaultOff',
          reporting_policy: 'Off',
          report_handle: ' bingle_reports ',
          eula_policy: 'Off',
          local_block_policy: 'Off',
          global_block_policy: 'Off',
          community_guidelines_url: 'https://example.org/guidelines',
          ios_bundle_id: 'com.example.app',
          registrar_url: ' https://registrar.example/staging ',
          build_number: 274,
        });
      },
    });

    await expect(loadApplicationBuildConfig()).resolves.toEqual({
      fundingMode: 'prepaid',
      notifyGatewayUrl: 'https://gw.example/dev',
      pushRegistration: false,
      env: 'production',
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'On',
      storeAndForwardControl: 'show',
      storeAndForwardPollIntervalSecs: 600,
      contentFilterPolicy: 'DefaultOff',
      reportingPolicy: 'Off',
      reportHandle: 'bingle_reports',
      eulaPolicy: 'Off',
      localBlockPolicy: 'Off',
      globalBlockPolicy: 'Off',
      communityGuidelinesUrl: 'https://example.org/guidelines',
      iosBundleId: 'com.example.app',
      registrarUrl: 'https://registrar.example/staging',
      buildNumber: 274,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: false,
    });
  });

  it('ignores the removed Sidewinder endpoint keys of an older bundle', async () => {
    // The Mailbox node is found on-chain from the app id (bingle_rust #246); an
    // old bundle may still carry the URL and token, and must parse unchanged.
    const old = setup({
      readFile: async () =>
        JSON.stringify({
          notify_gateway_url: 'https://gw.example/dev',
          store_and_forward_policy: 'On',
          sidewinder_node_url: 'http://sw:9101',
          sidewinder_token: 'tok',
        }),
    });
    const current = setup({
      readFile: async () =>
        JSON.stringify({
          notify_gateway_url: 'https://gw.example/dev',
          store_and_forward_policy: 'On',
        }),
    });

    const fromOld = await old.loadApplicationBuildConfig();
    expect(fromOld).toEqual(await current.loadApplicationBuildConfig());
    expect(fromOld.storeAndForwardPolicy).toBe('On');
    expect(Object.keys(fromOld).some(k => /sidewinder/i.test(k))).toBe(false);
  });

  it('falls back to the legacy notify_on_giveup boolean for the notify policy', async () => {
    const off = setup({
      readFile: async () => JSON.stringify({ notify_on_giveup: false }),
    });
    await expect(off.loadApplicationBuildConfig()).resolves.toMatchObject({
      notifyPolicy: 'DefaultOff',
    });

    const on = setup({
      readFile: async () => JSON.stringify({ notify_on_giveup: true }),
    });
    await expect(on.loadApplicationBuildConfig()).resolves.toMatchObject({
      notifyPolicy: 'DefaultOn',
    });
  });

  it('rejects an invalid policy value and defaults store-and-forward off', async () => {
    const { loadApplicationBuildConfig } = setup({
      readFile: async () =>
        JSON.stringify({
          notify_gateway_url: 'https://gw.example/dev',
          store_and_forward_policy: 'bogus',
        }),
    });

    await expect(loadApplicationBuildConfig()).resolves.toMatchObject({
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: null,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber: null,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: false,
    });
  });

  it('reads the store-and-forward control visibility, defaulting to show', async () => {
    const hidden = setup({
      readFile: async () =>
        JSON.stringify({ store_and_forward_control: 'hide' }),
    });
    await expect(hidden.loadApplicationBuildConfig()).resolves.toMatchObject({
      storeAndForwardControl: 'hide',
    });

    const bogus = setup({
      readFile: async () =>
        JSON.stringify({ store_and_forward_control: 'bogus' }),
    });
    await expect(bogus.loadApplicationBuildConfig()).resolves.toMatchObject({
      storeAndForwardControl: 'show',
    });
  });

  it('defaults the content filter policy to On when absent or invalid', async () => {
    const absent = setup({ readFile: async () => JSON.stringify({}) });
    await expect(absent.loadApplicationBuildConfig()).resolves.toMatchObject({
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: null,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber: null,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: false,
    });

    const bogus = setup({
      readFile: async () => JSON.stringify({ content_filter_policy: 'bogus' }),
    });
    await expect(bogus.loadApplicationBuildConfig()).resolves.toMatchObject({
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: null,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber: null,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: false,
    });

    const off = setup({
      readFile: async () => JSON.stringify({ content_filter_policy: 'Off' }),
    });
    await expect(off.loadApplicationBuildConfig()).resolves.toMatchObject({
      contentFilterPolicy: 'Off',
    });
  });

  it('treats a blank url as dormant and defaults env to sandbox', async () => {
    const { loadApplicationBuildConfig } = setup({
      readFile: async () =>
        JSON.stringify({ notify_gateway_url: '   ', env: 'weird' }),
    });

    await expect(loadApplicationBuildConfig()).resolves.toEqual({
      fundingMode: 'prepaid',
      notifyGatewayUrl: null,
      pushRegistration: false,
      env: 'sandbox',
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardControl: 'show',
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: null,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber: null,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: false,
    });
  });

  it('falls back to a dormant sandbox config when the file is unreadable', async () => {
    const { loadApplicationBuildConfig } = setup({
      readFile: async () => {
        throw new Error('missing');
      },
    });

    await expect(loadApplicationBuildConfig()).resolves.toEqual({
      fundingMode: 'prepaid',
      notifyGatewayUrl: null,
      pushRegistration: false,
      env: 'sandbox',
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardControl: 'show',
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: null,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber: null,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: true,
    });
  });
  it.each([['274'], [0], [-3], [2.5], [null]])(
    'ignores a build number of %p',
    async buildNumber => {
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify({ build_number: buildNumber }),
      });
      expect((await loadApplicationBuildConfig()).buildNumber).toBeNull();
    },
  );

  // Issue bingle_ux_rn#225.
  it.each([
    ['on', true],
    ['off', false],
    ['On', false],
    [true, false],
    [undefined, false],
    [null, false],
  ])('reads push_registration %p as %p', async (value, expected) => {
    const { loadApplicationBuildConfig } = setup({
      readFile: async () => JSON.stringify({ push_registration: value }),
    });
    expect((await loadApplicationBuildConfig()).pushRegistration).toBe(
      expected,
    );
  });

  it('reads the funding mode, failing closed to prepaid', async () => {
    const selfFunded = setup({
      readFile: async () => JSON.stringify({ funding_mode: 'self_funded' }),
    });
    await expect(
      selfFunded.loadApplicationBuildConfig(),
    ).resolves.toMatchObject({ fundingMode: 'selfFunded' });

    const prepaid = setup({
      readFile: async () => JSON.stringify({ funding_mode: 'prepaid' }),
    });
    await expect(prepaid.loadApplicationBuildConfig()).resolves.toMatchObject({
      fundingMode: 'prepaid',
    });

    const unknown = setup({
      readFile: async () => JSON.stringify({ funding_mode: 'free' }),
    });
    await expect(unknown.loadApplicationBuildConfig()).resolves.toMatchObject({
      fundingMode: 'prepaid',
    });
  });

  // Issue bingle_ux_rn#208: the IP family the engine binds, and whether Settings shows it.
  it.each(['auto', 'v4', 'v6'])('accepts an ip_family of %s', async value => {
    const { loadApplicationBuildConfig } = setup({
      readFile: async () =>
        JSON.stringify({ ip_family: value, ip_family_control: 'show' }),
    });
    await expect(loadApplicationBuildConfig()).resolves.toMatchObject({
      ipFamily: value,
      ipFamilyControl: 'show',
    });
  });

  it('defaults a missing ip_family and ip_family_control to auto and hide', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { loadApplicationBuildConfig } = setup({
      readFile: async () => JSON.stringify({}),
    });
    await expect(loadApplicationBuildConfig()).resolves.toMatchObject({
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: null,
      bestIpFamily: null,
      ageRestrictions: false,
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each([['ipv6'], ['V4'], [6], [true]])(
    'falls back to auto with a warning for an ip_family of %p',
    async value => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify({ ip_family: value }),
      });
      expect((await loadApplicationBuildConfig()).ipFamily).toBe('auto');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Unknown ip_family'),
      );
      warn.mockRestore();
    },
  );

  // Issue #54: age restrictions, which a flavour turns on. Only true turns them on.
  it.each([true, false])('accepts an age_restrictions of %p', async value => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { loadApplicationBuildConfig } = setup({
      readFile: async () => JSON.stringify({ age_restrictions: value }),
    });
    expect((await loadApplicationBuildConfig()).ageRestrictions).toBe(value);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each([['true'], [1], [{}]])(
    'leaves age restrictions off with a warning for %p',
    async value => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify({ age_restrictions: value }),
      });
      expect((await loadApplicationBuildConfig()).ageRestrictions).toBe(false);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('age_restrictions'),
      );
      warn.mockRestore();
    },
  );

  // Issue bingle_ux_rn#245 and #20: the engine's IPv6 triangle test, overridable per network.
  it.each([true, false])('accepts an ipv6_triangle_test of %p', async value => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { loadApplicationBuildConfig } = setup({
      readFile: async () => JSON.stringify({ ipv6_triangle_test: value }),
    });
    expect((await loadApplicationBuildConfig()).ipv6TriangleTest).toBe(value);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each([[{}], [{ ipv6_triangle_test: null }]])(
    "leaves the engine's default, without a warning, for %p",
    async content => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify(content),
      });
      expect((await loadApplicationBuildConfig()).ipv6TriangleTest).toBeNull();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    },
  );

  it.each([['true'], ['false'], [1], [{}]])(
    "leaves the engine's default with a warning for %p",
    async value => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify({ ipv6_triangle_test: value }),
      });
      expect((await loadApplicationBuildConfig()).ipv6TriangleTest).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('ipv6_triangle_test'),
      );
      warn.mockRestore();
    },
  );

  // Issue #31: registering over the IP family with the best connectivity
  // (bingle_rust #601), overridable per network. A missing key must reach the
  // engine as null, never false, so the engine's default applies once it flips.
  it.each([true, false])('accepts a best_ip_family of %p', async value => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { loadApplicationBuildConfig } = setup({
      readFile: async () => JSON.stringify({ best_ip_family: value }),
    });
    expect((await loadApplicationBuildConfig()).bestIpFamily).toBe(value);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each([[{}], [{ best_ip_family: null }]])(
    "leaves the engine's best IP family default, without a warning, for %p",
    async content => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify(content),
      });
      expect((await loadApplicationBuildConfig()).bestIpFamily).toBeNull();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    },
  );

  it.each([['true'], ['false'], [1], [0], [{}]])(
    "leaves the engine's best IP family default with a warning for %p",
    async value => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify({ best_ip_family: value }),
      });
      expect((await loadApplicationBuildConfig()).bestIpFamily).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('best_ip_family'),
      );
      warn.mockRestore();
    },
  );

  it.each([['Show'], ['visible'], [true], [null]])(
    'hides the IP family control for an ip_family_control of %p',
    async value => {
      const { loadApplicationBuildConfig } = setup({
        readFile: async () => JSON.stringify({ ip_family_control: value }),
      });
      expect((await loadApplicationBuildConfig()).ipFamilyControl).toBe('hide');
    },
  );
});
