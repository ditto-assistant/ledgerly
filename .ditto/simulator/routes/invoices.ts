import { BulkInvoiceInput, BulkInvoiceResult, CreateInvoiceInput, Invoice, InvoiceList, InvoiceStatusFilter } from "@ledgerly/contract";
import { bulkCreate, createInvoice, getInvoice, listInvoices, sendInvoice } from "../world";
import { BadRequest, idParam, input, reply, route } from "./http";

const OPENAPI = "packages/contract/openapi.json#/paths";

export const invoiceRoutes = [
  route("GET", "/api/invoices", `${OPENAPI}/~1api~1invoices/get (listInvoices)`, (req, _p, world) => {
    const status = InvoiceStatusFilter.default("all").safeParse(new URL(req.url).searchParams.get("status") ?? undefined);
    if (!status.success) throw new BadRequest("Invalid status filter");
    return reply(InvoiceList, listInvoices(world, status.data));
  }),
  route("POST", "/api/invoices", `${OPENAPI}/~1api~1invoices/post (createInvoice)`, async (req, _p, world) =>
    reply(Invoice, createInvoice(world, await input(req, CreateInvoiceInput)), 201),
  ),
  route("POST", "/api/invoices/bulk", `${OPENAPI}/~1api~1invoices~1bulk/post (bulkCreateInvoices)`, async (req, _p, world) =>
    reply(BulkInvoiceResult, bulkCreate(world, await input(req, BulkInvoiceInput)), 201),
  ),
  route("GET", "/api/invoices/{id}", `${OPENAPI}/~1api~1invoices~1{id}/get (getInvoice)`, (_req, params, world) =>
    reply(Invoice, getInvoice(world, idParam(params))),
  ),
  route("POST", "/api/invoices/{id}/send", `${OPENAPI}/~1api~1invoices~1{id}~1send/post (sendInvoice)`, (_req, params, world) =>
    reply(Invoice, sendInvoice(world, idParam(params))),
  ),
];
