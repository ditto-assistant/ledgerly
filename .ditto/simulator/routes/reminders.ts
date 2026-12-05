/**
 * The AI reminder email. The real API streams `token` events from the LLM
 * provider, then `done` with the subject split off the first line
 * (apps/api/src/app.ts POST /api/invoices/:id/reminders/draft). Here the text
 * comes from the scripted timelines in streams/reminder-*.json, filled from
 * the invoice, and arrives word by word at a seeded cadence.
 */
import { DraftReminderInput, Reminder, ReminderDraftEvent, SendReminderInput } from "@ledgerly/contract";
import { splitSubject } from "../../../apps/api/src/lib/llm/types";
import { renderReminder } from "../../../apps/api/src/lib/llm/template";
import { hashString, mulberry32, playTimeline, type TimelineFrame, tokenize } from "../runtime/core";
import firmJson from "../streams/reminder-firm.json";
import friendlyJson from "../streams/reminder-friendly.json";
import { ReminderStreamFile } from "../world/schema";
import { reminderContext, sendReminder } from "../world";
import { BadRequest, idParam, input, reply, route } from "./http";

const STREAMS = { friendly: ReminderStreamFile.parse(friendlyJson), firm: ReminderStreamFile.parse(firmJson) };

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const plural = (n: number) => (n === 1 ? "1 day" : `${n} days`);

export const reminderRoutes = [
  route("POST", "/api/invoices/{id}/reminders/draft", "packages/contract/openapi.json#/paths/~1api~1invoices~1{id}~1reminders~1draft/post (draftReminder)", async (req, params, world) => {
    const id = idParam(params);
    const body = DraftReminderInput.safeParse(await req.json().catch(() => ({})));
    if (!body.success) throw new BadRequest("Invalid request");
    const tone = body.data.tone;
    const ctx = reminderContext(world, id);

    let text: string;
    let provider: string;
    if (world.integrations.llm.provider === "template") {
      // The API's key-free provider: the same template, verbatim.
      text = renderReminder({ ...ctx, tone });
      provider = "template";
    } else {
      const vars: Record<string, string> = {
        invoiceNumber: ctx.invoiceNumber,
        amount: ctx.amount,
        dueDateLong: longDate(ctx.dueDate),
        greeting: ctx.contactName ? `Hi ${ctx.contactName.split(" ")[0]},` : `Hello ${ctx.clientName} team,`,
        overduePhrase: ctx.daysOverdue > 0 ? `, ${plural(ctx.daysOverdue)} ago` : "",
        daysOverdueText: plural(ctx.daysOverdue),
        senderName: ctx.senderName,
      };
      text = STREAMS[tone].lines.map((l) => l.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => vars[k] ?? "")).join("\n");
      provider = "openai-compatible";
    }

    const { firstTokenMs, tokenMs, jitterMs } = STREAMS[tone].cadence;
    const random = mulberry32(hashString(`${ctx.invoiceNumber}:${tone}`));
    const frames: TimelineFrame[] = tokenize(text).map((chunk, i) => ({
      afterMs: i === 0 ? firstTokenMs : tokenMs + Math.floor(random() * jitterMs),
      event: "token",
      data: ReminderDraftEvent.parse({ type: "token", text: chunk }),
    }));
    frames.push({ afterMs: tokenMs, event: "done", data: ReminderDraftEvent.parse({ type: "done", ...splitSubject(text), provider }) });
    return playTimeline(frames, req.signal);
  }),
  route("POST", "/api/invoices/{id}/reminders", "packages/contract/openapi.json#/paths/~1api~1invoices~1{id}~1reminders/post (sendReminder)", async (req, params, world) =>
    reply(Reminder, sendReminder(world, idParam(params), await input(req, SendReminderInput)), 201),
  ),
];
