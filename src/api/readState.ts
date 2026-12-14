/**
 * Unread state (issue bingle_ux_rn#180, badge part 1).
 *
 * Each conversation keeps the time it was last read. A received message is
 * unread when this client received it after that time. The state is an app
 * record in the engine's state file (bingle_ux_rn#196), so it is sealed with the contacts
 * and messages, survives restarts, and is kept per network like the identity
 * state. It replaced a plain `read_state_<network>.json` file.
 *
 * `since` is when the state was first written. Messages received before it
 * count as read, so the first launch of a build with unread tracking doesn't
 * mark the whole history unread.
 */
import type { AppRecordStore } from './appRecords';

export interface ReadState {
  /** Epoch millis the state was created; older messages count as read. */
  since: number;
  /** Epoch millis each conversation was last read, keyed by conversation key. */
  lastRead: Record<string, number>;
}

/** The time before which a conversation's received messages count as read. */
export function readUpTo(state: ReadState, key: string): number {
  return Math.max(state.since, state.lastRead[key] ?? 0);
}

/** Whether a message this client received at `receivedAt` is still unread. */
export function isUnread(
  state: ReadState,
  key: string,
  receivedAt: number,
): boolean {
  return receivedAt > readUpTo(state, key);
}

// Keep only well-formed entries; anything else is dropped rather than failing
// the load.
export function sanitizeReadState(raw: unknown): ReadState | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const { since, lastRead } = raw as { since?: unknown; lastRead?: unknown };
  if (typeof since !== 'number' || !Number.isFinite(since)) {
    return null;
  }
  const entries =
    typeof lastRead === 'object' && lastRead !== null
      ? Object.entries(lastRead as Record<string, unknown>).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === 'number' && Number.isFinite(entry[1]),
        )
      : [];
  return { since, lastRead: Object.fromEntries(entries) };
}

/**
 * Loads, caches and saves the read state in its app record.
 */
export class ReadStateStore {
  private state: ReadState | null = null;
  private loading: Promise<ReadState> | null = null;

  constructor(
    private readonly record: AppRecordStore<ReadState>,
    private readonly now: () => number = Date.now,
  ) {}

  async get(): Promise<ReadState> {
    if (this.state) {
      return this.state;
    }
    if (!this.loading) {
      this.loading = this.load().finally(() => {
        this.loading = null;
      });
    }
    return this.loading;
  }

  /**
   * Mark a conversation read up to now, given when this client received its
   * newest message (null when it has none). Saving rewrites the engine's whole
   * state file, so the state changes only when the conversation has a message
   * newer than it was last read (issue #30). Resolves true when it changed.
   */
  async markRead(
    key: string,
    newestReceivedAt: number | null,
  ): Promise<boolean> {
    const state = await this.get();
    if (newestReceivedAt === null || !isUnread(state, key, newestReceivedAt)) {
      return false;
    }
    state.lastRead[key] = Math.max(state.lastRead[key] ?? 0, this.now());
    await this.save(state);
    return true;
  }

  /** Forget the read state and remove its record (the account was deleted,
   * bingle_ux_rn#45). The next read starts afresh from then. */
  async clear(): Promise<void> {
    this.state = null;
    try {
      await this.record.remove();
    } catch (e) {
      console.warn('Failed to delete unread state:', e);
    }
  }

  private async load(): Promise<ReadState> {
    let state: ReadState | null = null;
    let readFailed = false;
    try {
      state = await this.record.read();
    } catch (e) {
      console.warn('Failed to read unread state:', e);
      readFailed = true;
    }
    if (!state) {
      // A missing record starts afresh from now, so the existing history counts
      // as read rather than all unread. After a failed read the fresh state is
      // kept in memory only: saving it would hide a file not yet migrated.
      state = { since: this.now(), lastRead: {} };
      if (!readFailed) {
        await this.save(state);
      }
    }
    this.state = state;
    return state;
  }

  private async save(state: ReadState): Promise<void> {
    try {
      await this.record.write(state);
    } catch (e) {
      // The in-memory state stays correct for this run; it is retried on the
      // next change.
      console.warn('Failed to save unread state:', e);
    }
  }
}
