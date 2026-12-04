"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { signOut, useSession } from "@/lib/auth/session";
import { useFlag } from "@/lib/flags/flags-provider";
import { Avatar } from "./avatar";
import { PaymentToasts } from "./payment-toasts";
import { BetaBadge } from "./status-badge";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useSession();
  const revenue = useFlag("revenue-dashboard");

  const nav = [
    { href: "/invoices", label: "Invoices" },
    { href: "/clients", label: "Clients" },
    ...(revenue ? [{ href: "/reports/revenue", label: "Revenue", beta: true }] : []),
    { href: "/settings", label: "Settings" },
  ];

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-stone-200 bg-white">
        <Link href="/invoices" className="flex items-center gap-2 px-5 py-5 text-lg font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand-700 text-sm text-white">L</span>
          Ledgerly
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-3">
          {nav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                  active ? "bg-brand-50 font-medium text-brand-900" : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                {item.label}
                {"beta" in item && item.beta ? <BetaBadge /> : null}
              </Link>
            );
          })}
        </nav>
        {user ? (
          <div className="flex items-center gap-3 border-t border-stone-200 p-4">
            <Avatar name={user.name} color="#0F766E" size="sm" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{user.name}</p>
              <p className="truncate text-xs text-stone-500">{user.email}</p>
            </div>
            <button
              type="button"
              className="text-xs text-stone-500 hover:text-stone-900"
              onClick={async () => {
                await signOut();
                router.push("/sign-in");
                router.refresh();
              }}
            >
              Sign out
            </button>
          </div>
        ) : null}
      </aside>
      <main className="min-w-0 flex-1 px-10 py-8">{children}</main>
      <PaymentToasts />
    </div>
  );
}
