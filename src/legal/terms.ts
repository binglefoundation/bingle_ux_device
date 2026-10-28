/**
 * The Bingle Terms of Use (issue #35): the UGC addendum to Apple's Standard
 * EULA that the app requires acceptance of on first run.
 *
 * This mirrors the published page (bingle_rust `docs/terms.md`); keep the two
 * in step. Increase TERMS_VERSION only for a change that materially affects
 * users' rights or obligations — the app then re-prompts for acceptance.
 * Editorial fixes keep the version.
 */
export const TERMS_VERSION = 2;

export const TERMS_TITLE = 'Bingle Terms of Use';

export interface TermsSection {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Shown after the bullets. */
  closing?: string[];
}

export const TERMS_SECTIONS: TermsSection[] = [
  {
    paragraphs: [
      'These Terms of Use apply to your use of the Bingle network, through any client app. The Bingle network is supported by the Bingle Foundation ("we", "us"). They apply in addition to the licence under which you obtained your client app. For App Store downloads, that is Apple\'s Standard Licensed Application End User License Agreement.',
      'By tapping Agree, you accept these terms. If you do not accept them, do not use the Bingle network.',
    ],
  },
  {
    heading: '1. How the Bingle network works',
    paragraphs: [
      'The Bingle network is a peer-to-peer, end-to-end encrypted messaging network. Your messages travel directly between devices, or are held in encrypted form until the recipient collects them. We cannot read your messages. Moderators see a message only when a user reports it, and then only what that user chooses to include in the report.',
    ],
  },
  {
    heading: '2. Zero tolerance for objectionable content and abusive users',
    paragraphs: [
      'You must follow the Bingle Community Guidelines. There is no tolerance for objectionable content or abusive behaviour. In particular, you must not use the Bingle network to send:',
    ],
    bullets: [
      'harassment, bullying, threats or incitement to violence;',
      'hate speech;',
      'sexual content sent without consent, or any sexual content involving a minor;',
      'content promoting suicide or self-injury;',
      'spam, scams or fraud;',
      'content that impersonates another person;',
      'offers of illegal or restricted goods or services;',
      'material that infringes copyright or other intellectual property rights;',
      'any other communication that is unlawful.',
    ],
    closing: [
      'Your client app may perform automated checks of messages on your local device before they are sent, and stop those containing offensive language.',
    ],
  },
  {
    heading: '3. Reporting',
    paragraphs: [
      "You can report a message you receive from within your client app. A report sends the message, its sender's cryptographic signature and, if you agree, the surrounding conversation to Bingle moderators.",
      'Filing a report you know to be false, or filing reports maliciously or to harass another user, is a breach of these terms.',
    ],
  },
  {
    heading: '4. Enforcement',
    paragraphs: [
      'If we find that a user has broken these terms or the Community Guidelines, we may, without notice:',
    ],
    bullets: [
      'block their identity from the Bingle network, so they can no longer send or receive messages through it;',
      'prevent them from registering a new handle or identity to get around a block;',
      'refer content to law enforcement where the law requires it or where someone is at risk of harm. Content involving the sexual exploitation of a minor is always referred.',
    ],
    closing: [
      'You can also block a user yourself from within your client app, so that you stop receiving their messages.',
    ],
  },
  {
    heading: '5. Changes to these terms',
    paragraphs: [
      'We may update these terms. When a change materially affects your rights or obligations, we increase the version number and your client app asks you to accept the new version before you can continue using it.',
    ],
  },
  {
    heading: '6. Contact',
    paragraphs: [
      'Questions about these terms or the Community Guidelines: open an issue at github.com/binglefoundation/bingle_rust, or report a message from within your client app.',
    ],
  },
];
