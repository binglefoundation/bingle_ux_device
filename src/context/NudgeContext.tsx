import { createContext, useContext } from 'react';

/**
 * Nudge-tap affordance state (issue #12), lifted to App.tsx so the tap — which
 * arrives at the app level — can drive a "checking for messages…" banner
 * rendered inside a screen (currently the Chat screen, below its header row).
 * The banner stays up until a new message arrives or the user dismisses it, so
 * both the setter side (the tap) and the clear side (a screen observing new
 * messages, or a tap on the banner) share this state.
 */
export type Nudge = {
  /** True from a nudge tap until a new message arrives or the user dismisses. */
  checkingForMessages: boolean;
  /** Clear the affordance (a new message appeared, or the banner was tapped). */
  dismissCheckingForMessages: () => void;
};

export const NudgeContext = createContext<Nudge>({
  checkingForMessages: false,
  dismissCheckingForMessages: () => {},
});

export const useNudge = (): Nudge => useContext(NudgeContext);
