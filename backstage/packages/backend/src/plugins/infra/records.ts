import { randomUUID } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { isIPv4 } from 'node:net';
import type { DatabaseService } from '@backstage/backend-plugin-api';
import { ConflictError, InputError, NotFoundError } from '@backstage/errors';
import { z } from 'zod';

type Database = Awaited<ReturnType<DatabaseService['getClient']>>;

const LABEL = /^[a-z0-9_]([-a-z0-9_]{0,61}[a-z0-9_])?$/;

function isHostName(name: string): boolean {
  return name.length <= 253 && name.split('.').every(l => LABEL.test(l));
}

const lower = z.string().trim().toLowerCase();

/** One line of a zone, as people edit it. A name has at most one record. */
export const recordSchema = z
  .object({
    zone: lower,
    /** Without the zone; "@" is the zone itself. */
    name: lower.refine(
      n => ['@', '*'].includes(n) || isHostName(n.replace(/^\*\./, '')),
      'Use letters, digits and hyphens for the name',
    ),
    type: z.enum(['A', 'CNAME']),
    value: lower.transform(v => v.replace(/\.$/, '')),
    description: z.string().trim().max(200).default(''),
    /** Ask https://<name>/ and report on the home page when it fails. */
    check: z.boolean().default(false),
  })
  .superRefine(({ zone, name, type, value, check }, ctx) => {
    const problem = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (check && name.startsWith('*')) {
      problem('check', 'A name with * cannot be checked');
    }
    if (type === 'A' && !isIPv4(value)) {
      problem('value', 'Enter an IPv4 address');
    }
    if (type === 'CNAME') {
      if (!isHostName(value) || isIPv4(value)) {
        problem('value', 'Enter a full host name');
      } else if (value === fullName(zone, name)) {
        problem('value', 'A name cannot lead to itself');
      }
      if (name === '@') problem('type', 'The zone itself needs an address');
    }
  });

export type RecordInput = z.infer<typeof recordSchema>;
export type DnsRecord = RecordInput & {
  id: string;
  /** Breaks more than itself when it is wrong; says what. */
  warning?: string;
  /** Serial of the zone that has the last change. */
  serial: number;
  updatedBy?: string;
  updatedAt: string;
};
export type Zone = { name: string; serial: number; nameServers: string[] };

/** What a zone starts with; afterwards the database is what counts. */
export type ZoneSeed = Zone & {
  records: (Omit<RecordInput, 'zone'> & { warning?: string })[];
};

export function fullName(zone: string, name: string): string {
  return name === '@' ? zone : `${name}.${zone}`;
}

function parseRecord(input: unknown): RecordInput {
  const { data, error } = recordSchema.safeParse(input);
  if (error) throw new InputError(error.issues.map(i => i.message).join('. '));
  return data;
}

/**
 * Zone file for CoreDNS. The last line tells the DNS servers that they have
 * all of it.
 */
export function renderZone(
  { name, serial, nameServers }: Zone,
  records: Pick<DnsRecord, 'name' | 'type' | 'value'>[],
): string {
  return [
    `$ORIGIN ${name}.`,
    '$TTL 300',
    `@ IN SOA sns.dns.icann.org. noc.dns.icann.org. ${serial} 7200 3600 1209600 300`,
    ...nameServers.map(server => `@ IN NS ${server}`),
    ...records.map(
      r => `${r.name} IN ${r.type} ${r.value}${r.type === 'CNAME' ? '.' : ''}`,
    ),
    '; end',
    '',
  ].join('\n');
}

export class RecordStore {
  static async create(db: Database, seeds: ZoneSeed[]) {
    if (!(await db.schema.hasTable('dns_zones'))) {
      await db.schema.createTable('dns_zones', table => {
        table.string('name').primary();
        table.bigInteger('serial').notNullable();
        table.text('name_servers').notNullable();
      });
    }
    if (!(await db.schema.hasTable('dns_records'))) {
      await db.schema.createTable('dns_records', table => {
        table.string('id').primary();
        table.string('zone').notNullable();
        table.string('name').notNullable();
        table.string('type').notNullable();
        table.string('value').notNullable();
        table.text('description').notNullable();
        table.boolean('check').notNullable();
        table.text('warning');
        table.bigInteger('serial').notNullable();
        table.string('updated_by');
        table.string('updated_at').notNullable();
        table.unique(['zone', 'name']);
      });
    }
    const store = new RecordStore(db);
    for (const seed of seeds) await store.seed(seed);
    return store;
  }

  private constructor(private readonly db: Database) {}

  /** Only a zone that is new here: never over what somebody edited. */
  private async seed({ name, serial, nameServers, records }: ZoneSeed) {
    const rows = records.map(({ warning, ...record }) => ({
      ...parseRecord({ ...record, zone: name }),
      id: randomUUID(),
      warning,
      serial,
      updated_at: new Date().toISOString(),
    }));
    await this.db.transaction(async tx => {
      if (await tx('dns_zones').where({ name }).first()) return;
      await tx('dns_zones').insert({
        name,
        serial,
        name_servers: JSON.stringify(nameServers),
      });
      if (rows.length) await tx('dns_records').insert(rows);
    });
  }

  async zones(): Promise<Zone[]> {
    const rows = await this.db('dns_zones').orderBy('name');
    return rows.map(row => ({
      name: row.name,
      // PostgreSQL returns a bigint as text.
      serial: Number(row.serial),
      nameServers: JSON.parse(row.name_servers),
    }));
  }

  async records(zone?: string): Promise<DnsRecord[]> {
    const rows = await this.db('dns_records')
      .where(zone ? { zone } : {})
      .orderBy(['zone', 'name']);
    return rows.map(row => ({
      id: row.id,
      zone: row.zone,
      name: row.name,
      type: row.type,
      value: row.value,
      description: row.description,
      check: Boolean(row.check),
      warning: row.warning ?? undefined,
      serial: Number(row.serial),
      updatedBy: row.updated_by ?? undefined,
      updatedAt: row.updated_at,
    }));
  }

  /** Zone file with the serial that belongs to it. */
  async file(name: string): Promise<string> {
    return this.db.transaction(
      async tx => {
        const store = new RecordStore(tx as Database);
        const zone = (await store.zones()).find(row => row.name === name);
        if (!zone) throw new NotFoundError('No such zone');
        return renderZone(zone, await store.records(name));
      },
      // One state for both reads; SQLite has only one kind.
      this.db.client.config.client === 'pg'
        ? { isolationLevel: 'repeatable read' }
        : undefined,
    );
  }

  /** The DNS servers reload a zone when its serial is higher. */
  private async nextSerial(tx: Database, zone: string): Promise<number> {
    const changed = await tx('dns_zones')
      .where({ name: zone })
      .increment('serial', 1);
    if (!changed) throw new InputError('Choose one of the zones');
    const { serial } = await tx('dns_zones').where({ name: zone }).first();
    return Number(serial);
  }

  private async checkFree(tx: Database, record: RecordInput, id?: string) {
    const { zone, name } = record;
    const other = await tx('dns_records').where({ zone, name }).first();
    if (other && other.id !== id) {
      throw new ConflictError(`${fullName(zone, name)} already exists`);
    }
  }

  async add(input: unknown, user: string): Promise<string> {
    const record = parseRecord(input);
    const id = randomUUID();
    await this.db.transaction(async tx => {
      const serial = await this.nextSerial(tx, record.zone);
      await this.checkFree(tx, record);
      await tx('dns_records').insert({
        ...record,
        id,
        serial,
        updated_by: user,
        updated_at: new Date().toISOString(),
      });
    });
    return id;
  }

  async change(id: string, input: unknown, user: string): Promise<void> {
    const record = parseRecord(input);
    await this.db.transaction(async tx => {
      const before = await tx('dns_records').where({ id }).first();
      if (!before) throw new NotFoundError('This name was deleted');
      if (before.zone !== record.zone) {
        throw new InputError('A name cannot move to another zone');
      }
      const serial = await this.nextSerial(tx, record.zone);
      await this.checkFree(tx, record, id);
      await tx('dns_records')
        .where({ id })
        .update({
          ...record,
          serial,
          updated_by: user,
          updated_at: new Date().toISOString(),
        });
    });
  }

  async remove(id: string): Promise<DnsRecord | undefined> {
    const record = (await this.records()).find(r => r.id === id);
    if (!record) return undefined;
    await this.db.transaction(async tx => {
      await this.nextSerial(tx, record.zone);
      await tx('dns_records').where({ id }).delete();
    });
    return record;
  }
}

/** Serial of the zone that a DNS server has now. */
export async function readSerial(
  address: string,
  zone: string,
): Promise<number | undefined> {
  const resolver = new Resolver({ timeout: 2_000, tries: 2 });
  try {
    resolver.setServers([address]);
    return (await resolver.resolveSoa(zone)).serial;
  } catch {
    return undefined;
  }
}
