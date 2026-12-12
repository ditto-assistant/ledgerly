import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { serverApi } from "@/lib/api/server";
import { NewClientForm } from "./new-client-form";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage() {
  const clients = await (await serverApi()).clients.list();
  return (
    <>
      <PageHeader title="Clients" description="The people and businesses you bill." />
      <div className="grid grid-cols-[1fr_22rem] gap-6">
        <ul className="card divide-y divide-stone-100">
          {clients.length === 0 ? <li className="p-8 text-center text-sm text-stone-500">No clients yet.</li> : null}
          {clients.map((c) => (
            <li key={c.id}>
              <Link href={`/clients/${c.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-stone-50">
                <Avatar name={c.name} color={c.avatarColor} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{c.name}</p>
                  <p className="truncate text-sm text-stone-500">
                    {c.contactName ? `${c.contactName} · ` : ""}
                    {c.email}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <NewClientForm />
      </div>
    </>
  );
}
