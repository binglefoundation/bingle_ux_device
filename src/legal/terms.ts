/**
 * The Bingler Terms of Use (issues #35, #110): the app's own terms, between the
 * user and Creatotronik Ltd, which the app requires acceptance of on first run.
 * They add to Apple's Standard EULA and incorporate the network's Community
 * Guidelines.
 *
 * This mirrors the published page (TERMS_URL, from the creatotronik_website
 * repository's `content/pages/bingler_terms/index.md`); keep the two in step.
 * Increase TERMS_VERSION only for a change that materially affects users'
 * rights or obligations — the app then re-prompts for acceptance. Editorial
 * fixes keep the version.
 */
export const TERMS_VERSION = 3;

export const TERMS_TITLE = 'Bingler Terms of Use';

/** The published copy. CloudFront serves only an explicit index.html. */
export const TERMS_URL = 'https://creatotronik.com/bingler_terms/index.html';

/**
 * The Bingler privacy policy (issue #44), from the creatotronik_website
 * repository's `content/pages/bingler_privacy/index.md`.
 */
export const PRIVACY_URL =
  'https://creatotronik.com/bingler_privacy/index.html';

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
      'These Terms of Use are an agreement between you and Creatotronik Ltd, a New Zealand company ("Creatotronik", "we", "us"). They cover your use of the Bingler app and of the services we run for it: account registration, notifications and moderation. On the Apple App Store, Bingler is published by an individual Apple Developer account holder on Creatotronik\'s behalf.',
      'By tapping Agree, you accept these terms. If you do not accept them, do not use Bingler.',
    ],
  },
  {
    heading: '1. Bingler and the Bingle network',
    paragraphs: [
      'Bingler is an app for the Bingle network, an open, peer-to-peer, end-to-end encrypted messaging network. Neither Creatotronik nor the App Store account holder controls the Bingle network. Other apps can use it too.',
    ],
    bullets: [
      'Your messages travel directly between devices, or are held in encrypted form until the recipient collects them. We cannot read them. Moderators see a message only when a user reports it, and then only what that user chooses to include in the report.',
      'Your account, its handle and its registration are recorded on a public blockchain. Anyone can read them, and they cannot be deleted.',
      'Your account is secured by a key held only on your device, and by its recovery phrase. We never see either, and we cannot recover your account if you lose them. Keep your recovery phrase safe and private.',
    ],
  },
  {
    heading: '2. Zero tolerance for objectionable content and abusive users',
    paragraphs: [
      'You must follow the Bingle Community Guidelines, published by the Bingle Foundation and linked from About. They are part of these terms: breaking them breaks these terms. There is no tolerance for objectionable content or abusive behaviour. In particular, you must not use Bingler to send:',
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
      'Bingler checks messages on your device before they are sent, and stops those containing offensive language.',
    ],
  },
  {
    heading: '3. Reporting',
    paragraphs: [
      "You can report a message you receive from within Bingler. A report sends the message, its sender's cryptographic signature and, if you agree, the surrounding conversation to Creatotronik's moderators.",
      'Filing a report you know to be false, or filing reports maliciously or to harass another user, is a breach of these terms.',
    ],
  },
  {
    heading: '4. Enforcement',
    paragraphs: [
      'We act on reports within 24 hours. If we find that a user has broken these terms or the Community Guidelines, we may, without notice:',
    ],
    bullets: [
      'block their account, so that Bingler rejects their messages. Bingler always honours these blocks;',
      'retire their handle, and refuse a new registration, so they cannot get around a block;',
      'refer content to law enforcement where the law requires it or where someone is at risk of harm. Content involving the sexual exploitation of a minor is always referred.',
    ],
    closing: [
      'We may also refuse to register an account.',
      'You can block a user yourself from within Bingler, so that you stop receiving their messages.',
    ],
  },
  {
    heading: '5. Your account and registration',
    paragraphs: [
      "Creating an account registers it on the Bingle network, through Creatotronik's registration service. Each Apple Account can register one account through Bingler from the App Store. If you already have an account, restore it with your recovery phrase instead of creating a new one.",
    ],
  },
  {
    heading: '6. Apple App Store',
    paragraphs: [
      "If you got Bingler from the Apple App Store, your licence to use the app is Apple's Standard Licensed Application End User License Agreement. These terms add to it. Bingler on the App Store is a paid app with no in-app purchases. Its price, payment and any refund are handled by Apple under Apple's terms.",
    ],
  },
  {
    heading: '7. No warranty',
    paragraphs: [
      'Bingler and our services are provided "as is". The Bingle network is run by many independent parties, so we cannot promise that it will always be available, or that any message will be delivered. To the extent the law allows, we are not liable for any loss arising from your use of Bingler or the Bingle network. Nothing in these terms limits rights you have under consumer law that cannot be excluded.',
    ],
  },
  {
    heading: '8. Changes to these terms',
    paragraphs: [
      'We may update these terms. When a change materially affects your rights or obligations, we increase the version number, and Bingler asks you to accept the new version before you can continue using it.',
    ],
  },
  {
    heading: '9. Governing law',
    paragraphs: [
      "These terms are governed by the law of New Zealand. Your licence to the app itself is governed as Apple's licence agreement provides. Consumer law where you live still applies to you.",
    ],
  },
  {
    heading: '10. Contact',
    paragraphs: [
      `Questions about these terms: email hello@creatotronik.com. To report a message, use Bingler's report option. These terms are also published at ${TERMS_URL}. How we handle your information is set out in the Bingler privacy policy, at ${PRIVACY_URL}.`,
    ],
  },
];
