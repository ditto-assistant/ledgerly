"use client";
/**
 * THE AUTH SEAM. Components read the user with `useSession()` and change it
 * with `signIn` / `signUp` / `signOut`. The session comes from the server
 * layout (Better Auth, via the API seam); nothing here talks to an auth SDK.
 */
import type { Session, SessionUser } from "@ledgerly/contract";
import { createContext, useContext, type ReactNode } from "react";
import { browserApi } from "../api/browser";

type SessionState = { status: "authenticated"; user: SessionUser } | { status: "unauthenticated"; user: null };

const SessionContext = createContext<SessionState>({ status: "unauthenticated", user: null });

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  const value: SessionState = session
    ? { status: "authenticated", user: session.user }
    : { status: "unauthenticated", user: null };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}

export const signIn = (email: string, password: string) => browserApi.auth.signIn(email, password);
export const signUp = (name: string, email: string, password: string) => browserApi.auth.signUp(name, email, password);
export const signOut = () => browserApi.auth.signOut();
