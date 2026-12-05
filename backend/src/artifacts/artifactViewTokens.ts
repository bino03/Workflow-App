import { randomBytes } from 'node:crypto';

/** What one token opens: one published copy, or one report of a project (with what sits beside it in `artifacts/`). */
export type ViewTarget = { kind: 'published'; artifactId: string } | { kind: 'report'; projectPath: string; name: string };

const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_TOKENS = 200;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * ADR 0044 point 5: the permission of `/artifact-view/<token>/` — 32 random bytes, in memory only (a restart forgets
 * them all), one artifact each, 12 h. Past MAX_TOKENS the oldest go.
 */
export class ArtifactViewTokens {
  private readonly tokens = new Map<string, { target: ViewTarget; expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  issue(target: ViewTarget): string {
    const token = randomBytes(32).toString('base64url');
    this.tokens.set(token, { target, expiresAt: this.now() + TTL_MS });
    // A Map keeps insertion order: the first keys are the oldest.
    while (this.tokens.size > MAX_TOKENS) this.tokens.delete(this.tokens.keys().next().value!);
    return token;
  }

  /** The target, or null for an unknown, malformed or expired token. */
  resolve(token: string): ViewTarget | null {
    if (!TOKEN.test(token)) return null;
    const entry = this.tokens.get(token);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.tokens.delete(token);
      return null;
    }
    return entry.target;
  }
}
