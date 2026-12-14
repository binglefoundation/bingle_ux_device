import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Text } from 'react-native';
import { useTransportNonce } from '../src/hooks/useTransportNonce';

const Probe = () => <Text>{String(useTransportNonce())}</Text>;

const render = () => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(<Probe />);
  });
  return renderer!;
};

const nonce = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.findByType(Text).props.children;

const emit = (event: Record<string, unknown>) =>
  ReactTestRenderer.act(() => {
    DeviceEventEmitter.emit('bingle:onListening', event);
  });

// Issue #17: the engine also sends onListening with `listening` still true when
// only the IPv6 reachability or the family in use changes; only the transport
// coming up counts.
describe('useTransportNonce', () => {
  it('counts only a change of listening from false to true', () => {
    const renderer = render();
    expect(nonce(renderer)).toBe('0');

    emit({ listening: true, nat_type: 'Restricted', nat_type_v6: 'Unknown' });
    expect(nonce(renderer)).toBe('1');

    emit({ listening: true, nat_type: 'Restricted', nat_type_v6: 'Open' });
    emit({ listening: true, nat_type: 'Restricted', ip_family_in_use: 'Both' });
    expect(nonce(renderer)).toBe('1');

    emit({ listening: false, nat_type: 'Unknown' });
    expect(nonce(renderer)).toBe('1');

    emit({ listening: true, nat_type: 'FullCone' });
    expect(nonce(renderer)).toBe('2');

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('ignores an event without a listening flag', () => {
    const renderer = render();
    emit({ nat_type: 'FullCone' });
    expect(nonce(renderer)).toBe('0');
    ReactTestRenderer.act(() => renderer.unmount());
  });
});
