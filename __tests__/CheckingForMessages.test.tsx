/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { View } from 'react-native';
import CheckingForMessages, {
  progressText,
} from '../src/components/CheckingForMessages';
import type { MailboxCheckProgress } from '../src/context/NudgeContext';

const check = (
  stage: MailboxCheckProgress['stage'],
  read = 0,
  retryInSecs: number | null = null,
): MailboxCheckProgress => ({ stage, read, retryInSecs });

describe('progressText (bingle_ux_rn#174)', () => {
  it('names each stage', () => {
    expect(progressText(null)).toBe('checking for messages…');
    expect(progressText(check('starting'))).toBe('checking for messages…');
    expect(progressText(check('connecting'))).toBe(
      'connecting to your Mailbox…',
    );
    expect(progressText(check('reading'))).toBe('reading your Mailbox…');
  });

  it('gives the retry delay when the Mailbox is unreachable', () => {
    expect(progressText(check('unreachable', 0, 20))).toBe(
      "can't reach your Mailbox, retrying in 20s…",
    );
    expect(progressText(check('unreachable'))).toBe(
      "can't reach your Mailbox, retrying…",
    );
  });

  it('counts the messages received once any arrive', () => {
    expect(progressText(check('reading', 1))).toBe('received 1 message…');
    expect(progressText(check('reading', 3))).toBe('received 3 messages…');
  });
});

describe('CheckingForMessages (bingle_ux_rn#174)', () => {
  const render = (props: React.ComponentProps<typeof CheckingForMessages>) => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<CheckingForMessages {...props} />);
    });
    return renderer!;
  };

  // The steps the bar has filled, by counting segments that carry a style
  // beyond the base one.
  const filledSteps = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root
      .findByProps({ testID: 'checking-for-messages-steps' })
      .findAll(node => node.type === View && Array.isArray(node.props.style))
      .filter(node => node.props.style[1] !== null).length;

  it('renders nothing when not visible', () => {
    expect(render({ visible: false }).toJSON()).toBeNull();
  });

  it('fills one more step at each stage', () => {
    expect(filledSteps(render({ visible: true }))).toBe(1);
    expect(
      filledSteps(render({ visible: true, progress: check('connecting') })),
    ).toBe(2);
    expect(
      filledSteps(render({ visible: true, progress: check('reading', 2) })),
    ).toBe(3);
  });

  it('holds the connecting step while the Mailbox is unreachable', () => {
    expect(
      filledSteps(
        render({ visible: true, progress: check('unreachable', 0, 10) }),
      ),
    ).toBe(2);
  });

  it('says the stage in its accessibility label', () => {
    const renderer = render({ visible: true, progress: check('connecting') });
    expect(
      renderer.root.findByProps({ testID: 'checking-for-messages' }).props
        .accessibilityLabel,
    ).toBe('connecting to your Mailbox… Tap to dismiss');
  });
});
