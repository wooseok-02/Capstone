'use strict';
import { entryDestination } from './entry-route';
import type { EntrySession, EntryDestination } from './entry-route';

// The demo is restricted to an explicit flag in unpackaged builds.
export const DEMO_FLAG = '--koko-ui-demo';
export function demoEnabled({ isPackaged, argv }: {
  isPackaged: boolean;
  argv: readonly string[];
}): boolean {
  return isPackaged === false && Array.isArray(argv) && argv.includes(DEMO_FLAG);
}
export function petDestination({ demoMode, session }: {
  demoMode: boolean;
  session: EntrySession | null | undefined;
}): EntryDestination {
  return demoMode ? 'workspace' : entryDestination(session);
}
export function workspaceConnection({ demoMode, session, apiUrl }: {
  demoMode: boolean;
  session: EntrySession | null | undefined;
  apiUrl: string;
}): {connected: boolean; loggedIn: boolean; serverConfigured: boolean; demoMode: boolean} {
  if (demoMode) return { connected: false, loggedIn: false, serverConfigured: false, demoMode: true };
  const loggedIn = Boolean(session?.user);
  return { connected: Boolean(session?.user && session?.access && apiUrl), loggedIn,
    serverConfigured: Boolean(apiUrl), demoMode: false };
}
