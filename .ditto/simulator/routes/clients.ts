import { Client, ClientList, CreateClientInput } from "@ledgerly/contract";
import { createClient, listClients } from "../world";
import { input, reply, route } from "./http";

export const clientRoutes = [
  route("GET", "/api/clients", "packages/contract/openapi.json#/paths/~1api~1clients/get (listClients)", (_req, _p, world) =>
    reply(ClientList, { clients: listClients(world) }),
  ),
  route("POST", "/api/clients", "packages/contract/openapi.json#/paths/~1api~1clients/post (createClient)", async (req, _p, world) =>
    reply(Client, createClient(world, await input(req, CreateClientInput)), 201),
  ),
];
