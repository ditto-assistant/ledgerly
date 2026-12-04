"use client";
import { createLedgerlyApi } from "./client";

/** API client for Client Components. Same origin; next.config.ts rewrites /api to the API. */
export const browserApi = createLedgerlyApi({ baseUrl: "" });
