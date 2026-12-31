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
  /** Only what a zone starts with: later it is edited on the page DNS. */
  zones: z
    .array(
      z.object({
        name: z.string(),
        serial: z.number(),
        nameServers: z.array(z.string()),
        records: z.array(
          z.object({
            name: z.string(),
            type: z.enum(['A', 'CNAME']).default('A'),
            value: z.string(),
            description: z.string().default(''),
            check: z.boolean().default(false),
            warning: z.string().optional(),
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
