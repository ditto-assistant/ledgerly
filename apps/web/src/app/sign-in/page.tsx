import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/server";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await getSession()) redirect("/invoices");
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2 text-xl font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-700 text-white">L</span>
          Ledgerly
        </div>
        <SignInForm />
        <p className="mt-6 text-center text-xs text-stone-500">
          Demo account: <span className="font-mono">ines@fernhollow.example.com</span> /{" "}
          <span className="font-mono">ledgerly-demo</span>
        </p>
      </div>
    </div>
  );
}
