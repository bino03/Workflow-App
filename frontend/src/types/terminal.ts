/**
 * Espelho de backend/src/terminals/{terminalsService,terminal.schemas,protocol,terminals.gateway}.ts
 * (docs/api.md → Terminais e Protocolo do WebSocket).
 */

/** running/exited vêm da memória do backend; stopped = gravado mas sem processo (o backend reiniciou, ou o bot parou-o). */
export type TerminalStatus = 'running' | 'exited' | 'stopped';

export type TerminalView = {
  id: string;
  /** null → a UI mostra o nome da pasta. */
  label: string | null;
  cwd: string;
  claudeSessionId: string;
  status: TerminalStatus;
  exitCode: number | null;
  createdAt: string;
  lastOpenedAt: string;
  /** Lançado com --remote-control (pelo bot de Telegram): também no app Claude. Reabrir mantém-no (ADR 0017). */
  remoteControl: boolean;
  /** Pré-visualização viva na tailnet (ADR 0018), ou null. */
  preview: TerminalPreview | null;
  /** Lançado por uma importação (ADR 0019). Os escondidos não vêm no GET /terminals até serem revelados. */
  importId: string | null;
  hidden: boolean;
  /** A conta do Claude em que corre (ADR 0027): 'primary' ou o UUID de uma conta extra. */
  accountId: string;
  /** O branch atual do git na pasta do terminal; null fora de um repositório ou com o HEAD solto (ADR 0036). */
  branch: string | null;
  /**
   * O que o claude de um terminal normal a correr está a fazer, pelos hooks (ADR 0031). null se não corre
   * ("Terminada" é o status) ou se não é um terminal normal. Mostrado como ícone de estado (`terminalDisplay.ts`).
   */
  activity: TerminalActivity | null;
  /** Os agentes que o claude lançou, deste lote (ADR 0031); [] quando activity é null. Só os `running` têm UI (`terminalDisplay.ts` → `runningAgents`). */
  agents: TerminalAgent[];
};

/** Só o que vem nos hooks: nunca o prompt nem o resultado. `done` fica até à mensagem seguinte do dono. */
export type TerminalAgent = {
  id: string;
  description: string | null;
  type: string | null;
  model: string | null;
  status: 'running' | 'done';
  startedAt: string;
  endedAt: string | null;
  /** O que está a fazer agora, ex. "Read app.ts" (ADR 0039): ferramenta + alvo curto, ≤ 60; null se terminou ou ainda não se sabe. */
  lastAction: string | null;
};

/** A trabalhar · Precisa de ti (permissão/pergunta) · À tua espera (acabou o turno, ou acabado de abrir). */
export type TerminalActivity = 'working' | 'needs-you' | 'waiting';

// ── Pré-visualização (backend/src/preview/{previewService,listeningPorts}.ts) ─────────────
export type TerminalPreview = { url: string; devPort: number; httpsPort: number; startedAt: string };
/** Uma porta TCP à escuta num processo abaixo do claude do terminal. */
export type DevPort = { port: number; pid: number; process: string };
/** Uma porta → ligada; várias → escolher uma e pedir de novo com devPort. */
export type StartPreviewResult = { preview: TerminalPreview } | { ports: DevPort[] };

export type TerminalSize = { cols: number; rows: number };

/** Resposta do reabrir: freshSession = não havia conversa gravada (.jsonl), começou uma nova no mesmo terminal. */
export type ReopenedTerminal = TerminalView & { freshSession: boolean };

export type CreateTerminalBody = TerminalSize & {
  cwd: string;
  mode: 'new' | 'resume' | 'continue';
  sessionId?: string;
  label?: string;
  /** Omitido: a conta ativa (ADR 0027). */
  accountId?: string;
};

// ── WebSocket (/api/terminals/:id/ws) ─────────────────────────────────
// Frames binários = bytes do terminal (nos dois sentidos); frames de texto = JSON de controlo.

export type ServerControlMessage =
  | { type: 'ready'; status: 'running' | 'exited'; exitCode: number | null }
  | { type: 'exit'; code: number };

export type ClientControlMessage = { type: 'resize'; cols: number; rows: number };

export const TERMINAL_LIMITS = { minCols: 2, maxCols: 1000, minRows: 1, maxRows: 500 } as const;

// ── WebSocket de eventos (/api/terminals/events/ws, ADR 0038) ─────────
/** Só servidor → cliente: o estado de um terminal normal e visível mudou (os mesmos campos do TerminalView). */
export type TerminalEventMessage = { type: 'terminal'; id: string; activity: TerminalActivity; agents: TerminalAgent[] };
/** A lista de artefactos de um projeto mudou (ADR 0044): quem a mostra relê `GET /api/artifacts`. */
export type ArtifactsEventMessage = { type: 'artifacts'; projectPath: string };
/** Tudo o que o canal de eventos envia (espelho de `EventsMessage` em backend/src/terminals/protocol.ts). */
export type EventsMessage = TerminalEventMessage | ArtifactsEventMessage;

/** Códigos de fecho do socket (os dois WebSockets). */
export const WS_CLOSE = {
  /** O terminal não está a correr em memória (parado, fechado, ou reaberto → ligar de novo). */
  terminalGone: 4404,
  /** A sessão de login acabou. */
  sessionEnded: 4401,
} as const;
