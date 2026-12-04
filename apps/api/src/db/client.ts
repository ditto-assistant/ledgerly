import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

// postgres-js connects lazily, so importing this module never opens a socket.
export const sql = postgres(env.DATABASE_URL, { max: 10, onnotice: () => {} });
export const db = drizzle(sql, { schema, casing: "snake_case" });
export type Db = typeof db;
export { schema };
