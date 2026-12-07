import { authRoutes } from "./auth";
import { clientRoutes } from "./clients";
import { eventRoutes } from "./events";
import { invoiceRoutes } from "./invoices";
import { checkoutControlRoutes, paymentRoutes } from "./payments";
import { reminderRoutes } from "./reminders";
import { reportRoutes } from "./reports";

/** Every route the app reaches through its API seam. Order matters only for overlapping paths. */
export const routes = [...authRoutes, ...clientRoutes, ...invoiceRoutes, ...paymentRoutes, ...reminderRoutes, ...reportRoutes, ...eventRoutes];

/** Simulator-only pages served under /__ditto_sim/. */
export const controlRoutes = [...checkoutControlRoutes];
