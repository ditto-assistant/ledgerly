"use client";
import { createContext, useContext, type ReactNode } from "react";
import { defaultFlagValues, type FlagKey, type FlagValues } from "./registry";

const FlagsContext = createContext<FlagValues>(defaultFlagValues());

/** Flags are evaluated on the server (see evaluate.ts) and handed to the client here. */
export function FlagsProvider({ values, children }: { values: FlagValues; children: ReactNode }) {
  return <FlagsContext.Provider value={values}>{children}</FlagsContext.Provider>;
}

export function useFlag(key: FlagKey): boolean {
  return useContext(FlagsContext)[key];
}
