import { createContext, useContext } from 'react';

/**
 * Nudge-tap affordance state (issue #12), lifted to App.tsx so the tap — which
 * arrives at the app level — can drive a "checking for messages…" banner
 * rendered inside a screen (the Chat screen and the conversation list). The
 * state is raised and cleared app-wide by `useNudgeTap` (issue #100); a screen
 * only renders it and lets a tap on the banner dismiss it.
 */
export type Nudge = {
  /** True from a nudge tap until cleared (see `useNudgeTap`) or dismissed. */
  checkingForMessages: boolean;
  /** Clear the affordance (the banner was tapped). */
  dismissCheckingForMessages: () => void;
};

export const NudgeContext = createContext<Nudge>({
  checkingForMessages: false,
  dismissCheckingForMessages: () => {},
});

export const useNudge = (): Nudge => useContext(NudgeContext);
