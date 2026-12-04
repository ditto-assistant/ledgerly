"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signIn, signUp } from "@/lib/auth/session";

export function SignInForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    try {
      const email = String(form.get("email"));
      const password = String(form.get("password"));
      if (mode === "sign-in") await signIn(email, password);
      else await signUp(String(form.get("name")), email, password);
      router.push("/invoices");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setPending(false);
    }
  }

  return (
    <form action={onSubmit} className="card space-y-4 p-6">
      <h1 className="text-lg font-semibold">{mode === "sign-in" ? "Sign in" : "Create your account"}</h1>
      {mode === "sign-up" ? (
        <div>
          <label className="label" htmlFor="name">Your name</label>
          <input className="input" id="name" name="name" required autoComplete="name" />
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="input" id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input
          className="input"
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
        />
      </div>
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      <button className="btn-primary w-full" disabled={pending}>
        {mode === "sign-in" ? "Sign in" : "Create account"}
      </button>
      <button
        type="button"
        className="w-full text-center text-sm text-stone-500 hover:text-stone-900"
        onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
      >
        {mode === "sign-in" ? "New to Ledgerly? Create an account" : "Have an account? Sign in"}
      </button>
    </form>
  );
}
