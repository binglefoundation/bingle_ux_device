import { createContext, useContext } from 'react';

/**
 * Where a Mailbox check has got to, for the nudge banner (issue bingle_ux_rn#174).
 * `starting` is the app's own stage, from the tap until the engine reports;
 * the rest come from the engine's `onMailboxProgress`. `read` counts the
 * messages received so far, and `retryInSecs` is set only when `unreachable`.
 */
export type MailboxCheckProgress = {
  stage: 'starting' | 'connecting' | 'reading' | 'unreachable';
  read: number;
  retryInSecs: number | null;
};

/**
 * Nudge-tap affordance state (issue bingle_ux_rn#12), lifted to App.tsx so the tap — which
 * arrives at the app level — can drive a "checking for messages…" banner
 * rendered inside a screen (the Chat screen and the conversation list). The
 * state is raised and cleared app-wide by `useNudgeTap` (issue bingle_ux_rn#100); a screen
 * only renders it and lets a tap on the banner dismiss it.
 */
export type Nudge = {
  /** True from a nudge tap until cleared (see `useNudgeTap`) or dismissed. */
  checkingForMessages: boolean;
  /** The check's stage while `checkingForMessages`, else null. */
  mailboxCheck: MailboxCheckProgress | null;
  /** Clear the affordance (the banner was tapped). */
  dismissCheckingForMessages: () => void;
};

export const NudgeContext = createContext<Nudge>({
  checkingForMessages: false,
  mailboxCheck: null,
  dismissCheckingForMessages: () => {},
});

export const useNudge = (): Nudge => useContext(NudgeContext);
