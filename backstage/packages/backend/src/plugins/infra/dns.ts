import { Resolver } from 'node:dns/promises';
import type { Inventory } from './inventory';

type Server = { name: string; address: string };

/** Absent addresses: the server did not answer. None: it has no such name. */
export type Answer = { server: string; addresses?: string[] };

export function fullName(zone: string, name: string): string {
  return name === '@' ? zone : `${name}.${zone}`;
}

function ask(server: Server): Resolver {
  const resolver = new Resolver({ timeout: 2_000, tries: 2 });
  resolver.setServers([server.address]);
  return resolver;
}

async function readAddresses(server: Server, name: string): Promise<Answer> {
  try {
    const addresses = await ask(server).resolve4(name);
    return { server: server.name, addresses: addresses.sort() };
  } catch (error: any) {
    const missing = ['ENOTFOUND', 'ENODATA'].includes(error?.code);
    return { server: server.name, addresses: missing ? [] : undefined };
  }
}

async function readSerial(server: Server, zone: string) {
  try {
    return (await ask(server).resolveSoa(zone)).serial;
  } catch {
    return undefined;
  }
}

/**
 * What each DNS server answers now. The zones themselves are in the NixOS
 * configuration of the servers; the inventory only knows which names to ask.
 */
export async function readDns(zones: Inventory['zones'], servers: Server[]) {
  const [states, names] = await Promise.all([
    Promise.all(
      zones.map(async ({ name, serial }) => ({
        name,
        listedSerial: serial,
        servers: await Promise.all(
          servers.map(async server => ({
            name: server.name,
            serial: await readSerial(server, name),
          })),
        ),
      })),
    ),
    Promise.all(
      zones.flatMap(zone =>
        zone.records.map(async ({ name, description, check }) => {
          const full = fullName(zone.name, name);
          return {
            zone: zone.name,
            name: full,
            description,
            check,
            answers: await Promise.all(
              servers.map(server => readAddresses(server, full)),
            ),
          };
        }),
      ),
    ),
  ]);
  return { zones: states, names };
}
