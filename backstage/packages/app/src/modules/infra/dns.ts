import { Level } from './parts';
import { Dns, DnsName, NameCheck } from './types';

/** Every address that some server gives for the name. */
export function addressesOf({ answers }: DnsName): string[] {
  return [...new Set(answers.flatMap(a => a.addresses ?? []))];
}

/** Servers that answered, but not all the same. */
function differ({ answers }: DnsName): boolean {
  const given = answers.flatMap(a => (a.addresses ? [a.addresses.join()] : []));
  return new Set(given).size > 1;
}

export function stateOf(
  name: DnsName,
  result: NameCheck | undefined,
): { level: Level; text: string } {
  if (differ(name)) {
    return { level: 'warning', text: 'The DNS servers answer differently' };
  }
  if (!name.answers.some(a => a.addresses)) {
    return { level: 'unknown', text: 'No DNS server answers' };
  }
  if (!addressesOf(name).length) return { level: 'error', text: 'Not in DNS' };
  if (!name.check) return { level: 'ok', text: 'In DNS' };
  if (!result) return { level: 'unknown', text: 'Checking…' };
  return { level: result.level, text: result.problem ?? 'Answers' };
}

/** Zones of which another server has a newer version. */
export function zonesBehind(dns: Dns | undefined, server: string): string[] {
  return (dns?.zones ?? [])
    .filter(({ servers }) => {
      const has = servers.find(s => s.name === server)?.serial;
      return has !== undefined && servers.some(s => (s.serial ?? 0) > has);
    })
    .map(zone => zone.name);
}

/** Zones that changed after the list of names was written. */
export function zonesNotListed(dns: Dns | undefined): string[] {
  return (dns?.zones ?? [])
    .filter(z => z.servers.some(s => (s.serial ?? 0) > z.listedSerial))
    .map(zone => zone.name);
}
