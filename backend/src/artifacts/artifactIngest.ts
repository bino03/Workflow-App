import { readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import { SESSION_STATE_FILES } from '../terminals/sessionState.js';
import type { SessionStateChange, SessionStateWatcher } from '../terminals/sessionStateWatcher.js';
import { ArtifactRejected, type ArtifactStore, type CopyPlan, artifactToolWrites } from './artifactStore.js';
import { allowedTranscript, applyEdits, findToolInput } from './artifactTranscript.js';
import { type HookRecord, hookRecordSchema } from './artifacts.schemas.js';

const DEBOUNCE_MS = 100;
/** A `tool_use` may not be in the transcript yet when the hook runs: retry this often, for this long (ADR 0045). */
const RETRY_MS = 500;
const RETRY_FOR_MS = 10_000;
const RECORD = /^\d{1,16}-[a-z0-9]{1,16}\.json$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ArtifactIngestOptions = {
  dataDir: string;
  store: ArtifactStore;
  watcher: Pick<SessionStateWatcher, 'subscribe'>;
  /** The saved cwd of a terminal (the project), or null when it is gone — then the hook's cwd is used. */
  terminalCwd: (terminalId: string) => string | null;
  /** The Claude config folders (`AccountDirs.roots()`): a transcript is only read inside them. */
  transcriptRoots: () => string[];
  /** A project's artifact list changed. */
  onChange: (projectPath: string) => void;
  log: Pick<FastifyBaseLogger, 'warn' | 'info'>;
  debounceMs?: number;
  retryMs?: number;
  retryForMs?: number;
};

/** The tool call is not in the transcript yet: keep the record and try again. */
class NotYet extends Error {}

/**
 * ADR 0044 point 2 / ADR 0045: copies each publication the session hook recorded, right away — the session-state
 * folder is deleted before every launch and when the terminal closes, and the page itself often lives in a
 * scratchpad. The record is deleted once handled; an invalid or refused one too, with a log line. Never throws.
 */
export class ArtifactIngest {
  private readonly stateDir: string;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly debounceMs: number;
  private readonly retryMs: number;
  private readonly retryForMs: number;
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly options: ArtifactIngestOptions) {
    this.stateDir = join(options.dataDir, SESSION_STATE_FILES.dir);
    this.debounceMs = options.debounceMs ?? DEBOUNCE_MS;
    this.retryMs = options.retryMs ?? RETRY_MS;
    this.retryForMs = options.retryForMs ?? RETRY_FOR_MS;
  }

  /** Subscribes, then handles what a previous backend left behind. */
  start(): void {
    this.unsubscribe ??= this.options.watcher.subscribe((change) => this.onChange(change));
    let terminals: string[] = [];
    try {
      terminals = readdirSync(this.stateDir);
    } catch {
      // No session state yet.
    }
    for (const terminalId of terminals) if (UUID.test(terminalId)) this.ingest(terminalId);
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private onChange({ terminalId, path }: SessionStateChange): void {
    if (path === SESSION_STATE_FILES.artifactsTouch) {
      this.touched(terminalId);
      return;
    }
    if (!path.startsWith(`${SESSION_STATE_FILES.artifacts}/`) || !path.endsWith('.json')) return;
    this.schedule(terminalId, this.debounceMs);
  }

  /**
   * Phase 3: a report in `<project>/artifacts/` was written. Nothing to copy (reports are read from the disk); the
   * open pages only need to reread the list of the terminal's project — its SAVED cwd, never the hook's.
   */
  private touched(terminalId: string): void {
    const key = `touch:${terminalId}`;
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        const projectPath = this.options.terminalCwd(terminalId);
        if (projectPath) this.options.onChange(projectPath);
      }, this.debounceMs),
    );
  }

  private schedule(terminalId: string, delay: number): void {
    clearTimeout(this.timers.get(terminalId));
    this.timers.set(
      terminalId,
      setTimeout(() => {
        this.timers.delete(terminalId);
        this.ingest(terminalId);
      }, delay),
    );
  }

  /** Every pending record of one terminal, oldest first. Public for tests. */
  ingest(terminalId: string, now = Date.now()): void {
    const folder = join(this.stateDir, terminalId, SESSION_STATE_FILES.artifacts);
    let names: string[];
    try {
      names = readdirSync(folder).filter((name) => RECORD.test(name)).sort();
    } catch {
      return;
    }
    const changed = new Set<string>();
    for (const name of names) {
      const file = join(folder, name);
      try {
        const projectPath = this.handle(terminalId, file, now);
        if (projectPath) changed.add(projectPath);
      } catch (error) {
        if (error instanceof NotYet) {
          // Later records of the same artifact must not overtake this one.
          this.schedule(terminalId, this.retryMs);
          break;
        }
        this.options.log.warn({ terminalId, record: name, reason: error instanceof Error ? error.message : String(error) }, 'artifacts: publication not copied');
      }
      try {
        unlinkSync(file);
      } catch {
        // Already gone (a second pass of the same change).
      }
    }
    for (const projectPath of changed) this.options.onChange(projectPath);
  }

  private handle(terminalId: string, file: string, now: number): string | null {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      throw new ArtifactRejected('unreadable record');
    }
    const parsed = hookRecordSchema.safeParse(raw);
    if (!parsed.success) throw new ArtifactRejected('invalid record');
    const record = parsed.data;
    const projectPath = this.options.terminalCwd(terminalId) ?? record.cwd;
    if (!projectPath) throw new ArtifactRejected('no project for the terminal');
    const plan = this.plan(record, projectPath, terminalId, now);
    const meta = this.options.store.save(plan);
    this.options.log.info({ terminalId, artifactId: meta.artifactId, source: record.source, files: meta.files.length }, 'artifacts: copy saved');
    return projectPath;
  }

  private plan(record: HookRecord, projectPath: string, terminalId: string, now: number): CopyPlan {
    const base = { record, projectPath, terminalId, remove: [] as string[] };
    switch (record.source) {
      case 'artifact': {
        // A type's artifact (a canvas) sends only the files that changed: the others stay (ADR 0047).
        const { writes, page } = artifactToolWrites(record);
        return { ...base, writes, page: record.typed ? null : page, keepPrevious: record.typed };
      }
      case 'publish_files': {
        const writes = Object.entries(record.files).map(([published, origin]) => ({
          published,
          origin: isAbsolute(origin) ? origin : resolve(record.cwd ?? projectPath, origin),
        }));
        return { ...base, writes, keepPrevious: record.mode !== 'replace', remove: record.remove };
      }
      case 'publish_version': {
        const content = this.toolInput(record, now).content;
        if (typeof content !== 'string') throw new ArtifactRejected('publish_version without content in the transcript');
        return { ...base, writes: [{ published: 'index.html', content }], keepPrevious: true, page: 'index.html' };
      }
      case 'edit_version': {
        const previous = this.options.store.readMeta(record.artifactId);
        if (!previous) throw new ArtifactRejected('edit_version without a previous copy');
        const target = record.editPath ?? previous.page ?? 'index.html';
        const text = this.options.store.readText(record.artifactId, target);
        if (text === null) throw new ArtifactRejected(`edit_version: ${target} not in the copy`);
        const edited = applyEdits(text, this.toolInput(record, now).edits);
        if (edited === null) throw new ArtifactRejected('edit_version: the edits do not apply to the copy');
        return { ...base, writes: [{ published: target, content: edited }], keepPrevious: true };
      }
    }
  }

  /** The tool call's input from the transcript; NotYet while it may still be written (ADR 0045 point 5). */
  private toolInput(record: HookRecord, now: number): Record<string, unknown> {
    const transcript = allowedTranscript(record.transcript, this.options.transcriptRoots());
    if (!transcript) throw new ArtifactRejected('no readable transcript');
    const input = findToolInput(transcript, { toolUseId: record.toolUseId, nameSuffix: record.source });
    if (input) return input;
    if (now - Date.parse(record.at) < this.retryForMs) throw new NotYet();
    throw new ArtifactRejected('the tool call is not in the transcript');
  }
}
