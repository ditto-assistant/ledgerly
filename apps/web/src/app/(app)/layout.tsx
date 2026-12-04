import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { requireSession } from "@/lib/auth/server";
import { SessionProvider } from "@/lib/auth/session";
import { evaluateFlags, flagAttributes } from "@/lib/flags/evaluate";
import { FlagsProvider } from "@/lib/flags/flags-provider";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  const flags = await evaluateFlags(flagAttributes(session.user));
  return (
    <SessionProvider session={session}>
      <FlagsProvider values={flags}>
        <AppShell>{children}</AppShell>
      </FlagsProvider>
    </SessionProvider>
  );
}
