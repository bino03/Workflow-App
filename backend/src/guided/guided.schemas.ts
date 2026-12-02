import { z } from 'zod';
import { colsSchema, rowsSchema } from '../terminals/protocol.js';

/**
 * Guided sessions (ADR 0020) — mirrored in `frontend/src/types/guided.ts`. The files the hook writes are
 * parsed here too: they come from a process the backend started, but a bad one must never break a request.
 */

export const guidedPurposeSchema = z.enum(['create', 'upwork']);

const instant = z.iso.datetime();

/** The longest option preview kept. Longer ones are cut, not rejected: a rejected one would drop the whole question. */
export const PREVIEW_MAX = 8000;

/** One AskUserQuestion question, as the tool sends it. */
export const questionSchema = z.object({
  question: z.string().min(1).max(2000),
  header: z.string().max(200).default(''),
  multiSelect: z.boolean().default(false),
  options: z
    .array(
      z.object({
        label: z.string().min(1).max(500),
        description: z.string().max(2000).default(''),
        /** The option's sketch (plain text, shown monospaced), as `/create` sends for the interface structure. */
        preview: z
          .string()
          .transform((text) => text.slice(0, PREVIEW_MAX))
          .optional(),
      }),
    )
    .min(1)
    .max(10),
});

/** `pending-<requestId>.json`, written by the hook while it waits. */
export const pendingFileSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('question'),
    requestId: z.uuid(),
    pid: z.number().int().positive(),
    at: instant,
    questions: z.array(questionSchema).min(1).max(8),
  }),
  z.object({
    type: z.literal('permission'),
    requestId: z.uuid(),
    pid: z.number().int().positive(),
    at: instant,
    tool: z.string().min(1).max(200),
    summary: z.string().max(2000),
  }),
]);

export const guidedMetaSchema = z.object({
  id: z.uuid(),
  purpose: guidedPurposeSchema,
  terminalId: z.uuid(),
  claudeSessionId: z.uuid(),
  createdAt: instant,
});

/** Perguntar (a card per permission) or Automático (the hook allows them) — ADR 0021. Questions always ask. */
export const guidedModeSchema = z.enum(['ask', 'auto']);

/** `DATA_DIR/guided-control/<id>.json`, backend-only: the hook reads the mode, and the start for the destination rule. */
export const guidedControlSchema = z.object({
  version: z.literal(1),
  mode: guidedModeSchema,
  startedAt: instant,
  /** For the hook's per-purpose rules (ADR 0022): here, not in meta.json, which Claude may write. Absent before it. */
  purpose: guidedPurposeSchema.optional(),
  /**
   * ADR 0033: the session also answers in the Claude app (`/remote-control` was written to its PTY). The hook then
   * leaves questions and permissions to Claude Code's own prompts, which the app shows. Absent = false.
   */
  remote: z.boolean().optional(),
  /** While `remote`: the page hides the conversation (`hidden`) or keeps it (`open`). The owner can switch. */
  display: z.enum(['hidden', 'open']).optional(),
});

/**
 * The `/create` result (Workflow: docs/skills/skill-create.md → "Modo app", the source of truth). Unknown
 * fields are dropped; a `version` other than 1 is a contract the app does not know.
 */
export const createResultSchema = z.object({
  version: z.literal(1),
  status: z.enum(['done', 'failed']),
  projectPath: z.string().min(1).max(1024).nullable().default(null),
  projectName: z.string().min(1).max(200).nullable().default(null),
  summary: z.string().max(20_000).default(''),
  openDecisions: z.array(z.string().max(2000)).max(100).default([]),
  nextStep: z.string().max(500).nullable().default(null),
  // `null` too: the skill writes it on success ("error": null), and that is not an invalid result.
  error: z.string().max(2000).nullable().default(null),
});

// Request bodies.

/** Key = the question's text, value = the chosen label, labels joined by `, ` (multiSelect), or the "Outro" text. */
export const answerBodySchema = z.object({
  requestId: z.uuid(),
  answers: z.record(z.string().min(1).max(2000), z.string().trim().min(1).max(4000)),
});

export const permissionBodySchema = z.object({
  requestId: z.uuid(),
  decision: z.enum(['allow', 'deny']),
});

export const messageBodySchema = z.object({ text: z.string().trim().min(1).max(8000) });

export const modeBodySchema = z.object({ mode: guidedModeSchema });

export const guidedDisplaySchema = z.enum(['hidden', 'open']);
/** "Continuar no Claude app" (ADR 0033), and the later switch between Esconder aqui / Manter aberto. */
export const displayBodySchema = z.object({ display: guidedDisplaySchema });

export const resumeBodySchema = z.object({ cols: colsSchema, rows: rowsSchema });

/** `after` = how many feed entries the client already has (0 or absent = all). */
export const feedQuerySchema = z.object({ after: z.coerce.number().int().min(0).max(1_000_000).default(0) });

export type GuidedPurpose = z.infer<typeof guidedPurposeSchema>;
export type Question = z.infer<typeof questionSchema>;
export type PendingFile = z.infer<typeof pendingFileSchema>;
export type GuidedMeta = z.infer<typeof guidedMetaSchema>;
export type GuidedMode = z.infer<typeof guidedModeSchema>;
export type GuidedControl = z.infer<typeof guidedControlSchema>;
export type GuidedDisplay = z.infer<typeof guidedDisplaySchema>;
export type CreateResult = z.infer<typeof createResultSchema>;

export type GuidedStatus = 'working' | 'question' | 'permission' | 'waiting-text' | 'needs-you' | 'stopped' | 'done' | 'failed';

export type GuidedPending =
  | { requestId: string; type: 'question'; questions: Question[] }
  | { requestId: string; type: 'permission'; tool: string; summary: string }
  | null;

export type GuidedView = {
  id: string;
  purpose: GuidedPurpose;
  status: GuidedStatus;
  terminalId: string;
  createdAt: string;
  /** How permissions are decided (ADR 0021). */
  mode: GuidedMode;
  /** ADR 0033: also answering in the Claude app. The status stays the real one (a question there reads as `needs-you`). */
  remote: boolean;
  /** Only with `remote`: what the page shows. */
  display: GuidedDisplay | null;
  pending: GuidedPending;
  result: CreateResult | null;
  /** Why it failed when there is no usable result (an invalid result.json). */
  error: string | null;
};
