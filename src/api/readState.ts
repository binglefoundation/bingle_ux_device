/**
 * Unread state (issue #180, badge part 1).
 *
 * Each conversation keeps the time it was last read. A received message is
 * unread when this client received it after that time. The state lives in a
 * small per-network file next to the identity state, so it survives restarts
 * and mainnet and testnet keep their own.
 *
 * `since` is when this file was first written. Messages received before it
 * count as read, so the first launch of a build with unread tracking doesn't
 * mark the whole history unread.
 */
import RNFS from 'react-native-fs';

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
function sanitize(raw: unknown): ReadState | null {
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
 * Loads, caches and saves the read state. The file path is resolved on first
 * use, as it depends on the network the engine loaded.
 */
export class ReadStateStore {
  private state: ReadState | null = null;
  private loading: Promise<ReadState> | null = null;

  constructor(
    private readonly filePath: () => Promise<string>,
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

  /** Mark a conversation read up to now. */
  async markRead(key: string): Promise<void> {
    const state = await this.get();
    state.lastRead[key] = Math.max(state.lastRead[key] ?? 0, this.now());
    await this.save(state);
  }

  /** Forget the read state and delete its file (the account was deleted, #45).
   * The next read starts afresh from then. */
  async clear(): Promise<void> {
    this.state = null;
    try {
      const path = await this.filePath();
      if (await RNFS.exists(path)) {
        await RNFS.unlink(path);
      }
    } catch (e) {
      console.warn('Failed to delete unread state:', e);
    }
  }

  private async load(): Promise<ReadState> {
    const path = await this.filePath();
    let state: ReadState | null = null;
    try {
      if (await RNFS.exists(path)) {
        state = sanitize(JSON.parse(await RNFS.readFile(path, 'utf8')));
      }
    } catch (e) {
      console.warn('Failed to read unread state:', e);
    }
    if (!state) {
      // A missing or unreadable file starts afresh from now, so the existing
      // history counts as read rather than all unread.
      state = { since: this.now(), lastRead: {} };
      await this.save(state, path);
    }
    this.state = state;
    return state;
  }

  private async save(state: ReadState, path?: string): Promise<void> {
    try {
      await RNFS.writeFile(
        path ?? (await this.filePath()),
        JSON.stringify(state),
        'utf8',
      );
    } catch (e) {
      // The in-memory state stays correct for this run; it is retried on the
      // next change.
      console.warn('Failed to save unread state:', e);
    }
  }
}
