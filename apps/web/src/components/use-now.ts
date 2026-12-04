"use client";
import { useEffect, useState } from "react";

/** The current time, refreshed every minute. Time-dependent UI reads the clock only through this hook. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
