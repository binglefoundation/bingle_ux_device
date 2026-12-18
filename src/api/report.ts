/**
 * Content reporting (issue bingle_ux_rn#33, App Store guideline 1.2).
 *
 * A report is a JSON message sent to the build's report handle, where the
 * gateway (bingle_rust #96) forwards it to moderators, whose tools check its
 * signatures. The payload carries the reported
 * message's sender signature, which covers
 * `sender_address | recipient_address | sent_time (BE i64) | text`, so
 * moderators can verify authorship and forged report content is detectable.
 *
 * Reporting is enabled by the build's `reporting_policy` (on/off only) plus a
 * configured `report_handle`; see applicationBuildConfig.ts.
 */
import { appRecordStore } from './appRecords';

import { loadApplicationBuildConfig } from './applicationBuildConfig';
import { client, engineHandleKey, getStateDir, Message } from './client';
import { APP_VERSION } from '../constants';

export const REPORT_TYPE = 'bingle_report';
export const REPORT_VERSION = 1;

/** Report reasons, adapted from Meta's Community Standards for 1:1 chat. */
export const REPORT_CATEGORIES = [
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'hate_speech', label: 'Hate speech' },
  { id: 'violence', label: 'Violence or credible threats' },
  { id: 'sexual_content', label: 'Nudity or sexual content' },
  {
    id: 'sexual_exploitation',
    label: 'Sexual exploitation (incl. of a minor)',
  },
  { id: 'self_harm', label: 'Suicide or self-injury' },
  { id: 'spam', label: 'Spam' },
  { id: 'scam', label: 'Scam or fraud' },
  { id: 'impersonation', label: 'Impersonation' },
  { id: 'illegal_goods', label: 'Restricted or illegal goods' },
  { id: 'other', label: 'Something else' },
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number]['id'];

export function categoryLabel(category: ReportCategory): string {
  const found = REPORT_CATEGORIES.find(c => c.id === category);
  return found ? found.label : category;
}

/** Context is the reported message plus the larger of the previous
 * CONTEXT_MIN_MESSAGES messages or those in the previous CONTEXT_WINDOW_MS,
 * capped at CONTEXT_MAX_MESSAGES to bound the report size. */
export const CONTEXT_MIN_MESSAGES = 5;
export const CONTEXT_WINDOW_MS = 5 * 60 * 1000;
export const CONTEXT_MAX_MESSAGES = 50;

/** At most RATE_LIMIT_COUNT reports per rolling RATE_LIMIT_WINDOW_MS. */
export const RATE_LIMIT_COUNT = 5;
export const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** A message as it appears in a report: everything needed to verify its
 * signature. `signature` is null for the reporter's own (unsigned) messages. */
export interface ReportedMessage {
  id: string;
  sender_handle: string;
  sender_address: string | null;
  recipient_address: string | null;
  sent_time: number | null;
  text: string;
  signature: string | null;
}

export interface ReportPayload {
  type: typeof REPORT_TYPE;
  version: typeof REPORT_VERSION;
  reporter: { handle: string; address: string | null };
  reported: { handle: string; address: string | null };
  category: ReportCategory;
  details: string | null;
  message: ReportedMessage;
  context: ReportedMessage[];
  reported_at: number;
  app_version: string;
}

export interface Reporter {
  handle: string;
  address: string | null;
}

export interface ReportDraft {
  reporter: Reporter;
  reportedHandle: string;
  message: Message;
  /** The conversation the message belongs to, in send-time order. */
  conversation: Message[];
  category: ReportCategory;
  details: string;
  includeContext: boolean;
}

function sentMs(message: Message): number {
  return new Date(message.sentAt).getTime();
}

/** The context messages preceding `reported` (not including it), oldest
 * first. */
export function selectContext(
  conversation: Message[],
  reported: Message,
): Message[] {
  const index = conversation.findIndex(m => m.id === reported.id);
  if (index <= 0) {
    return [];
  }
  const before = conversation.slice(0, index);
  const windowStart = sentMs(reported) - CONTEXT_WINDOW_MS;
  const inWindow = before.filter(m => sentMs(m) >= windowStart).length;
  const count = Math.min(
    Math.max(CONTEXT_MIN_MESSAGES, inWindow),
    CONTEXT_MAX_MESSAGES,
  );
  return before.slice(-count);
}

function toReportedMessage(
  message: Message,
  reporter: Reporter,
  reportedHandle: string,
): ReportedMessage {
  const fromReporter = message.sender === 'me';
  // algoAddress is the conversation peer's address on every message.
  const peerAddress = message.algoAddress ?? null;
  return {
    id: message.id,
    sender_handle: fromReporter ? reporter.handle : reportedHandle,
    sender_address: fromReporter ? reporter.address : peerAddress,
    recipient_address: fromReporter ? peerAddress : reporter.address,
    sent_time: message.signedSentTime ?? null,
    text: message.text,
    signature: fromReporter ? null : (message.signature ?? null),
  };
}

export function buildReportPayload(
  draft: ReportDraft,
  now: number = Date.now(),
): ReportPayload {
  const details = draft.details.trim();
  const context = draft.includeContext
    ? selectContext(draft.conversation, draft.message)
    : [];
  return {
    type: REPORT_TYPE,
    version: REPORT_VERSION,
    reporter: {
      handle: draft.reporter.handle,
      address: draft.reporter.address,
    },
    reported: {
      handle: draft.reportedHandle,
      address: draft.message.algoAddress ?? null,
    },
    category: draft.category,
    details: details.length > 0 ? details : null,
    message: toReportedMessage(
      draft.message,
      draft.reporter,
      draft.reportedHandle,
    ),
    context: context.map(m =>
      toReportedMessage(m, draft.reporter, draft.reportedHandle),
    ),
    reported_at: now,
    app_version: APP_VERSION,
  };
}

function formatTime(ms: number | null): string {
  return ms === null ? 'unknown time' : new Date(ms).toLocaleString();
}

/** The human-readable report shown on the confirm step. `includeContext` is
 * the reporter's choice, so an empty context reads differently when they asked
 * for it but the reported message had nothing before it on this device. */
export function describeReport(
  payload: ReportPayload,
  includeContext: boolean,
): string {
  const lines = [
    `Reported user: ${payload.reported.handle}`,
    `Reason: ${categoryLabel(payload.category)}`,
    `Your description: ${payload.details ?? '(none)'}`,
    '',
    'Reported message:',
    `  ${payload.message.sender_handle} (${formatTime(payload.message.sent_time)}): ${payload.message.text}`,
  ];
  if (payload.context.length > 0) {
    lines.push('', `Conversation context (${payload.context.length}):`);
    for (const m of payload.context) {
      lines.push(`  ${m.sender_handle}: ${m.text}`);
    }
  } else if (includeContext) {
    lines.push(
      '',
      'Conversation context: none: there are no earlier messages in this conversation on this device',
    );
  } else {
    lines.push('', 'Conversation context: not included');
  }
  return lines.join('\n');
}

/** The report a message carries, when its text is a report payload this
 * client sent, or null for any other text. */
export function parseReportPayload(text: string): ReportPayload | null {
  if (!text.startsWith('{')) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      (parsed as { type?: unknown }).type === REPORT_TYPE
    ) {
      return parsed as ReportPayload;
    }
  } catch {
    // Not JSON: an ordinary message.
  }
  return null;
}

/** A sent report as the moderators' conversation shows it (#13): who was
 * reported and when their message was sent, instead of the raw JSON. */
export function reportSentSummary(payload: ReportPayload): string {
  const handle = payload.reported?.handle ?? 'unknown user';
  const sentTime = payload.message?.sent_time ?? null;
  const reason =
    typeof payload.category === 'string'
      ? `\nReason: ${categoryLabel(payload.category)}`
      : '';
  return `Report sent: a message from ${handle} (${formatTime(sentTime)})${reason}`;
}

/** The text to show for a message in the moderators' conversation: a sent
 * report as its summary, anything else as it is. */
export function moderatorsMessageText(text: string): string {
  const payload = parseReportPayload(text);
  return payload ? reportSentSummary(payload) : text;
}

/** Whether `handle` is the build's report account, matched by engine handle
 * key, whether or not reporting is switched on. */
export async function isReportAccount(handle: string): Promise<boolean> {
  const { reportHandle } = await loadApplicationBuildConfig();
  const key = engineHandleKey(reportHandle);
  return key !== '' && engineHandleKey(handle) === key;
}

/** Whether reporting is available in this build, and where reports go. */
export async function getReportingConfig(): Promise<{
  enabled: boolean;
  reportHandle: string | null;
}> {
  const config = await loadApplicationBuildConfig();
  const policyOn =
    config.reportingPolicy === 'On' || config.reportingPolicy === 'DefaultOn';
  const enabled = policyOn && config.reportHandle !== null;
  return { enabled, reportHandle: enabled ? config.reportHandle : null };
}

interface ReportLogEntry {
  messageId: string;
  at: number;
}

// The file the log of sent reports was kept in before bingle_ux_rn#196, next to the
// per-network identity state. The log is now an app record in that state file,
// so mainnet and testnet are still limited independently.
function reportLogPath(network: string | null): string {
  const suffix =
    network && network.trim().length > 0 ? network.trim() : 'unknown';
  return `${getStateDir()}/report_log_${suffix}.json`;
}

// Well-formed entries only; anything else is dropped.
const sanitizeReportLog = (parsed: unknown): ReportLogEntry[] | null =>
  Array.isArray(parsed)
    ? parsed.filter(
        (e): e is ReportLogEntry =>
          e !== null &&
          typeof e === 'object' &&
          typeof e.messageId === 'string' &&
          typeof e.at === 'number',
      )
    : null;

const reportLogRecord = (network: string | null) =>
  appRecordStore<ReportLogEntry[]>(
    'report_log',
    () => reportLogPath(network),
    sanitizeReportLog,
    client,
  );

export async function loadReportLog(
  network: string | null,
): Promise<ReportLogEntry[]> {
  try {
    return (await reportLogRecord(network).read()) ?? [];
  } catch (e) {
    console.warn('Failed to read report log:', e);
    return [];
  }
}

export type ReportBlock = 'duplicate' | 'rate_limited';

/** Why a new report of `messageId` is not allowed, or null if it is. */
export function checkReportAllowed(
  log: ReportLogEntry[],
  messageId: string,
  now: number = Date.now(),
): ReportBlock | null {
  if (log.some(e => e.messageId === messageId)) {
    return 'duplicate';
  }
  const recent = log.filter(e => now - e.at < RATE_LIMIT_WINDOW_MS).length;
  return recent >= RATE_LIMIT_COUNT ? 'rate_limited' : null;
}

export function reportBlockMessage(block: ReportBlock): string {
  return block === 'duplicate'
    ? "You've already reported this message."
    : "You've sent the maximum number of reports for now. Please try again later.";
}

/**
 * Send a report, enforcing dedup and the rate limit. The report is queued, so
 * the background drain delivers it (directly or via store-and-forward) even if
 * the device is offline right now.
 */
export async function sendReport(
  network: string | null,
  reportHandle: string,
  payload: ReportPayload,
): Promise<void> {
  const log = await loadReportLog(network);
  const block = checkReportAllowed(
    log,
    payload.message.id,
    payload.reported_at,
  );
  if (block) {
    throw new ReportBlockedError(block);
  }
  await client.queueMessage(reportHandle, JSON.stringify(payload));
  // Bounded to the most recent 500 reports: far more than the rate-limit
  // window needs, and enough to dedup any message still likely to be reported.
  const next = [
    ...log,
    { messageId: payload.message.id, at: payload.reported_at },
  ].slice(-500);
  await reportLogRecord(network).write(next);
}

export class ReportBlockedError extends Error {
  readonly block: ReportBlock;
  constructor(block: ReportBlock) {
    super(reportBlockMessage(block));
    this.name = 'ReportBlockedError';
    this.block = block;
  }
}
