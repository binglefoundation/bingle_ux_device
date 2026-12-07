import { createContext, useContext } from 'react';

/**
 * The signed-in account's registered handle and ACTIVE state, resolved once by
 * App.tsx and held in memory. Screens read from here instead of calling
 * `getKeypairStatus` on every fetch: once the keypair is ACTIVE the handle is
 * permanently registered to the address, so there is nothing left to re-check.
 */
export type Account = {
  /** The registered handle (e.g. "alice"), or null before it is known. */
  myHandle: string | null;
  /** True once the keypair has reached the ACTIVE state. */
  isActive: boolean;
  /** Return to first run after the account was deleted (issue bingle_ux_rn#45). */
  onAccountDeleted: () => void;
};

export const AccountContext = createContext<Account>({
  myHandle: null,
  isActive: false,
  onAccountDeleted: () => {},
});

export const useAccount = (): Account => useContext(AccountContext);
