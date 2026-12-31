import { Dns, DnsRecord, InfraChecks, NameCheck } from './types';

export function fullName({ zone, name }: Pick<DnsRecord, 'zone' | 'name'>) {
  return name === '@' ? zone : `${name}.${zone}`;
}

export type NameRow = DnsRecord & {
  fullName: string;
  /** Absent when nobody asked for one, or before the first answer. */
  result?: NameCheck;
  /** DNS servers that do not have the last change yet. */
  waitingFor: string[];
};

export function toNameRows(
  dns: Dns | undefined,
  checks: InfraChecks | undefined,
): NameRow[] {
  return (dns?.records ?? []).map(record => {
    const name = fullName(record);
    const zone = dns?.zones.find(z => z.name === record.zone);
    return {
      ...record,
      fullName: name,
      result: record.check
        ? checks?.names.find(n => n.name === name && !n.namespace)
        : undefined,
      waitingFor: (zone?.servers ?? [])
        .filter(s => s.serial !== undefined && s.serial < record.serial)
        .map(s => s.name),
    };
  });
}

/** Zones in which a server is behind; a deleted name counts as well. */
export function zonesBehind(dns: Dns | undefined, server: string): string[] {
  return (dns?.zones ?? [])
    .filter(({ serial, servers }) => {
      const has = servers.find(s => s.name === server)?.serial;
      return has !== undefined && has < serial;
    })
    .map(zone => zone.name);
}
