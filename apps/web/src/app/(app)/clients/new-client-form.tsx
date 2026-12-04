"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { browserApi } from "@/lib/api/browser";
import { AVATAR_COLORS, randomAvatarColor } from "@/lib/random";

export function NewClientForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  // Picked at random on the client (Math.random); a simulator must seed it.
  // The server renders a fixed color; the random pick happens after hydration
  // so server and client markup match.
  const [color, setColor] = useState<string>(AVATAR_COLORS[0]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time, client-only random pick
  useEffect(() => setColor(randomAvatarColor()), []);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(form: FormData) {
    setPending(true);
    setError(null);
    try {
      await browserApi.clients.create({
        name: String(form.get("name")),
        contactName: String(form.get("contactName") ?? "") || undefined,
        email: String(form.get("email")),
        avatarColor: color,
      });
      setName("");
      setColor(randomAvatarColor());
      (document.getElementById("new-client") as HTMLFormElement | null)?.reset();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the client");
    }
    setPending(false);
  }

  return (
    <form id="new-client" action={onSubmit} className="card h-fit space-y-4 p-5">
      <h2 className="font-semibold">Add a client</h2>
      <div className="flex items-center gap-3">
        <Avatar name={name || "New client"} color={color} size="lg" />
        <button type="button" className="btn-ghost text-xs" onClick={() => setColor(randomAvatarColor())}>
          Shuffle color
        </button>
      </div>
      <div>
        <label className="label" htmlFor="client-name">Business name</label>
        <input id="client-name" name="name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="client-contact">Contact name</label>
        <input id="client-contact" name="contactName" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="client-email">Billing email</label>
        <input id="client-email" name="email" type="email" className="input" required />
      </div>
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      <button className="btn-primary w-full" disabled={pending}>Add client</button>
    </form>
  );
}
