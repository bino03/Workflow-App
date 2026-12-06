import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { isArtifactViewPath, viewNotFound } from '../artifacts/artifactViewHeaders.js';
import { isSpaNavigation, sendSpaIndex } from './spa.js';

/**
 * Every error the API can return. The frontend mirrors these 1:1 in
 * `frontend/src/errors/errorMessages.ts` — change both in the same commit.
 */
export const ErrorCode = {
  // COMMON
  COMMON_001: { status: 400, message: 'Validation failed' },
  COMMON_002: { status: 500, message: 'Internal error' },
  COMMON_003: { status: 404, message: 'Route not found' },
  // AUTH
  AUTH_001: { status: 401, message: 'Invalid credentials' },
  AUTH_002: { status: 401, message: 'Not authenticated' },
  AUTH_003: { status: 403, message: 'Origin not allowed' },
  AUTH_004: { status: 429, message: 'Too many login attempts' },
  AUTH_005: { status: 401, message: 'Passkey not accepted' },
  AUTH_006: { status: 403, message: 'Wrong password' },
  AUTH_007: { status: 409, message: 'Passkey limit reached' },
  AUTH_008: { status: 400, message: 'Passkey registration failed' },
  AUTH_009: { status: 404, message: 'Passkey not found' },
  // LIBRARY
  LIBRARY_001: { status: 500, message: 'Workflow library folder not found (WORKFLOW_PATH/library)' },
  // LIBRARY_002–005 were the direct skill upload (ADR 0014, replaced by 0019): retired, never reused.
  // TERMINAL
  TERMINAL_001: { status: 404, message: 'Terminal not found' },
  TERMINAL_002: { status: 409, message: 'MAX_TERMINALS reached' },
  TERMINAL_003: { status: 409, message: 'Session already open in another terminal' },
  TERMINAL_004: { status: 404, message: 'Saved session not found' },
  TERMINAL_005: { status: 503, message: 'claude binary not found (CLAUDE_BIN)' },
  TERMINAL_006: { status: 409, message: 'Terminal is already running' },
  TERMINAL_007: { status: 409, message: 'Folder not trusted by Claude Code yet' },
  TERMINAL_008: { status: 409, message: 'An --add-dir folder not trusted by Claude Code yet (DATA_DIR is trusted by the app itself, ADR 0049)' },
  // PREVIEW
  PREVIEW_001: { status: 409, message: 'No dev server listening in this terminal' },
  PREVIEW_002: { status: 409, message: 'Terminal is not running' },
  PREVIEW_003: { status: 400, message: 'That port is not listening in this terminal' },
  PREVIEW_004: { status: 409, message: 'Every preview port is in use (PREVIEW_HTTPS_PORTS)' },
  PREVIEW_005: { status: 503, message: 'Tailscale did not answer' },
  PREVIEW_006: { status: 404, message: 'Previews are off (TAILSCALE_BIN)' },
  PREVIEW_007: { status: 503, message: 'Tailscale Serve is not enabled on the tailnet' },
  // APPRUN (spec correr-a-app)
  APPRUN_001: { status: 409, message: 'The app of this project is already running' },
  APPRUN_002: { status: 422, message: 'This project has no /run and /stop skills' },
  APPRUN_003: { status: 404, message: 'The app of this project is not running' },
  APPRUN_004: { status: 422, message: 'The Workflow App cannot run itself' },
  // FOLDER
  FOLDER_001: { status: 403, message: 'Folder does not exist or is outside ALLOWED_ROOTS' },
  // SESSION
  SESSION_001: { status: 404, message: 'No saved session in this folder' },
  // KEYBIND
  KEYBIND_001: { status: 400, message: 'Key combination not allowed' },
  KEYBIND_002: { status: 409, message: 'Key combination already used by another action' },
  KEYBIND_003: { status: 404, message: 'Unknown shortcut action' },
  // IMPORT (ADR 0019)
  IMPORT_001: { status: 404, message: 'Import not found' },
  IMPORT_002: { status: 409, message: 'Another import is still open' },
  IMPORT_003: { status: 409, message: 'The Workflow repository has uncommitted changes' },
  IMPORT_004: { status: 400, message: 'Too many files, too large, or a file path is not allowed' },
  IMPORT_005: { status: 409, message: 'The import is not in a state that allows this' },
  IMPORT_006: { status: 500, message: 'git refused the operation in the Workflow repository' },
  // GUIDED (ADR 0020)
  GUIDED_001: { status: 404, message: 'Guided session not found' },
  GUIDED_002: { status: 409, message: 'That request was already answered or is no longer waiting' },
  GUIDED_003: { status: 409, message: 'The guided session is not running' },
  GUIDED_004: { status: 409, message: 'Claude is still working; wait for it to stop before writing' },
  GUIDED_005: { status: 409, message: 'The guided session is already in the Claude app' },
  GUIDED_006: { status: 409, message: 'This kind of guided session does not continue in the Claude app' },
  // CREATE (spec novo-projeto-guiado)
  CREATE_001: { status: 409, message: 'Another project is being created' },
  CREATE_002: { status: 409, message: 'The project was not created, or its folder does not exist' },
  // UPWORK (ADR 0022)
  UPWORK_001: { status: 404, message: 'Application not found' },
  UPWORK_002: { status: 409, message: 'Fill in the freelancer profile before the first application' },
  UPWORK_003: { status: 409, message: 'A project can only be created from a won application' },
  UPWORK_004: { status: 409, message: 'The application is archived' },
  UPWORK_005: { status: 409, message: 'The application has no session any more (archived)' },
  UPWORK_006: { status: 404, message: 'Attachment not found' },
  UPWORK_007: { status: 409, message: 'No screenshots to prepare (none listed, none in the portfolio, or no PORTFOLIO_PATH)' },
  // ACCOUNT (ADR 0027)
  ACCOUNT_001: { status: 404, message: 'Account not found' },
  ACCOUNT_002: { status: 409, message: 'Account limit reached (5 in total)' },
  ACCOUNT_003: { status: 409, message: 'The primary account cannot be removed' },
  ACCOUNT_004: { status: 409, message: 'The account has running terminals' },
  ACCOUNT_005: { status: 500, message: 'Could not prepare or clean the account folder; nothing was deleted' },
  // PROJECT (ADR 0028)
  PROJECT_001: { status: 404, message: 'Project is not in the Workflow registry any more' },
  PROJECT_002: { status: 404, message: 'Environment not found' },
  PROJECT_003: { status: 404, message: 'Deploy not found' },
  // TASK (ADR 0037)
  TASK_001: { status: 404, message: 'Task not found' },
  TASK_002: { status: 409, message: 'This project already has the maximum number of tasks' },
  TASK_003: { status: 409, message: 'A task with this id already exists' },
  // ARTIFACT (ADR 0044)
  ARTIFACT_001: { status: 404, message: 'Artifact not found' },
  ARTIFACT_002: { status: 409, message: 'This artifact comes from a claude.ai type and only opens there' },
  ARTIFACT_003: { status: 404, message: 'Report not found in the project artifacts folder' },
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ErrorCode;

export type FieldError = { field: string; message: string };

export type ErrorResponse = {
  errorCode: ErrorCode;
  message: string;
  fieldErrors?: FieldError[];
};

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly fieldErrors?: FieldError[],
  ) {
    super(message ?? ErrorCode[code].message);
    this.name = 'AppError';
    this.status = ErrorCode[code].status;
  }
}

export function fieldErrorsFromZod(error: ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : '(root)',
    message: issue.message,
  }));
}

export function toErrorResponse(error: AppError): ErrorResponse {
  return {
    errorCode: error.code,
    message: error.message,
    ...(error.fieldErrors && error.fieldErrors.length > 0 ? { fieldErrors: error.fieldErrors } : {}),
  };
}

function normalize(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) return new AppError('COMMON_001', undefined, fieldErrorsFromZod(error));

  const fastifyError = error as Partial<FastifyError>;
  // Fastify's own client errors (malformed JSON, wrong content type, body too large…).
  if (fastifyError.statusCode && fastifyError.statusCode >= 400 && fastifyError.statusCode < 500) {
    return new AppError('COMMON_001', fastifyError.code ?? 'Bad request');
  }
  return new AppError('COMMON_002');
}

export type ErrorHandlerOptions = {
  /** Browser navigations outside /api get the SPA's index.html instead of a JSON 404. */
  spaFallback?: boolean;
};

/** The single error handler of the app — every error response goes through here. */
export function registerErrorHandler(app: FastifyInstance, { spaFallback = false }: ErrorHandlerOptions = {}): void {
  app.setErrorHandler((error, request, reply) => {
    const appError = normalize(error);
    if (appError.status >= 500) {
      request.log.error({ err: error }, 'unhandled error');
    } else {
      request.log.info({ errorCode: appError.code }, appError.message);
    }
    return reply.status(appError.status).send(toErrorResponse(appError));
  });

  app.setNotFoundHandler((request, reply) => {
    // What the router does not match under /artifact-view (e.g. `%2e%2e`) keeps that space's bare 404 and headers.
    if (isArtifactViewPath(request.url)) return viewNotFound(reply);
    if (spaFallback && isSpaNavigation(request)) return sendSpaIndex(reply);
    const appError = new AppError('COMMON_003', `Route not found: ${request.method}`);
    return reply.status(appError.status).send(toErrorResponse(appError));
  });
}
