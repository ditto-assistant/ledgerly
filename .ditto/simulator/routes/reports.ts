import { Integrations, RevenueReport } from "@ledgerly/contract";
import { z } from "zod";
import { revenue } from "../world";
import { BadRequest, reply, route } from "./http";

const Months = z.coerce.number().int().min(1).max(24).default(6);

export const reportRoutes = [
  route("GET", "/api/reports/revenue", "packages/contract/openapi.json#/paths/~1api~1reports~1revenue/get (getRevenueReport)", (req, _p, world) => {
    const months = Months.safeParse(new URL(req.url).searchParams.get("months") ?? undefined);
    if (!months.success) throw new BadRequest("Invalid months");
    return reply(RevenueReport, revenue(world, months.data));
  }),
  route("GET", "/api/integrations", "packages/contract/openapi.json#/paths/~1api~1integrations/get (getIntegrations)", (_req, _p, world) =>
    reply(Integrations, world.integrations),
  ),
];
