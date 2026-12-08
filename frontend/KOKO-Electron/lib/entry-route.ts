'use strict';

// Authentication remains authoritative in the Electron main process.
export interface EntrySession {
  user?: unknown;
  access?: unknown;
}
export type EntryDestination = 'workspace' | 'auth';

export function entryDestination(session: EntrySession | null | undefined): EntryDestination {
  return session?.user && typeof session.access === 'string' && session.access.length > 0
    ? 'workspace'
    : 'auth';
}

/** A restored session never opens a workspace until the user requests it. */
export function shouldOpenAfterLogin({ phase, interactive, session }: {
  phase: string;
  interactive: boolean;
  session: EntrySession | null | undefined;
}): boolean {
  return phase === 'authenticated' && interactive && entryDestination(session) === 'workspace';
}
