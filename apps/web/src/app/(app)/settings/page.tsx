import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { serverApi } from "@/lib/api/server";
import { requireSession } from "@/lib/auth/server";
import { evaluateFlags, flagAttributes, flagSource } from "@/lib/flags/evaluate";
import { FLAG_KEYS, FLAGS } from "@/lib/flags/registry";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await requireSession();
  const [integrations, flags] = await Promise.all([
    (await serverApi()).integrations.get(),
    evaluateFlags(flagAttributes(session.user)),
  ]);

  const rows = [
    {
      name: "Stripe Checkout",
      on: integrations.stripe.configured,
      detail: integrations.stripe.configured ? "Card payments via Checkout (test mode)." : "Not configured. Set STRIPE_SECRET_KEY.",
    },
    {
      name: "Slack payment alerts",
      on: integrations.slack.configured,
      detail: integrations.slack.configured ? "Posts to your incoming webhook when a client pays." : "Not configured. Set SLACK_WEBHOOK_URL.",
    },
    {
      name: "AI reminder writer",
      on: integrations.llm.provider === "openai-compatible",
      detail:
        integrations.llm.provider === "openai-compatible"
          ? `OpenAI-compatible endpoint, model ${integrations.llm.model}.`
          : "Using the built-in template writer. Set LLM_API_KEY to use a model.",
    },
  ];

  return (
    <>
      <PageHeader title="Settings" description={`Signed in as ${session.user.email}`} />
      <section aria-labelledby="integrations" className="mb-8 max-w-3xl">
        <h2 id="integrations" className="mb-3 font-semibold">Integrations</h2>
        <ul className="card divide-y divide-stone-100">
          {rows.map((r) => (
            <li key={r.name} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <p className="font-medium">{r.name}</p>
                <p className="text-sm text-stone-500">{r.detail}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.on ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>
                {r.on ? "Connected" : "Off"}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="flags" className="max-w-3xl">
        <h2 id="flags" className="mb-3 font-semibold">
          Feature flags <span className="text-sm font-normal text-stone-500">(source: {flagSource() === "growthbook" ? "GrowthBook" : "local features.json"})</span>
        </h2>
        <ul className="card divide-y divide-stone-100">
          {FLAG_KEYS.map((key) => (
            <li key={key} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <p className="font-mono text-sm">{key}</p>
                <p className="text-sm text-stone-500">{FLAGS[key].description}</p>
              </div>
              <span className="text-xs text-stone-500">{FLAGS[key].audience}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${flags[key] ? "bg-emerald-50 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>
                {flags[key] ? "On" : "Off"}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
