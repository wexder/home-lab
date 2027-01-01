import { z } from 'zod';

/**
 * What no API of the lab knows. It has internal addresses, so it is not in
 * this repository: office-kubernetes/helm/backstage/inventory.sh seals it.
 */
const inventorySchema = z.object({
  vlans: z
    .array(
      z.object({
        /** Absent for an untagged network. */
        id: z.number().optional(),
        name: z.string(),
        cidr: z.string(),
        gateway: z.string().optional(),
        purpose: z.string(),
      }),
    )
    .default([]),
  devices: z
    .array(
      z.object({
        name: z.string(),
        kind: z.enum(['host', 'network', 'storage', 'dns', 'management']),
        description: z.string(),
        address: z.string(),
        /** Checked with a TCP connection. */
        port: z.number(),
        /** Catalog entity, e.g. resource:default/host-node01. */
        entity: z.string().optional(),
      }),
    )
    .default([]),
  /**
   * Which names to ask the DNS servers for. The zones themselves are in the
   * NixOS configuration of the servers.
   */
  zones: z
    .array(
      z.object({
        name: z.string(),
        /** Of the zone when this list was written; a newer one shows on the page. */
        serial: z.number(),
        records: z.array(
          z.object({
            name: z.string(),
            description: z.string().default(''),
            /** Ask https://<name>/ and report on the home page when it fails. */
            check: z.boolean().default(false),
          }),
        ),
      }),
    )
    .default([]),
});

export type Inventory = z.infer<typeof inventorySchema>;

export function parseInventory(text: string | undefined): Inventory {
  if (!text) return inventorySchema.parse({});
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    // The message of JSON.parse quotes the text.
    throw new Error('homelab.inventory is not valid JSON');
  }
  return inventorySchema.parse(json);
}
