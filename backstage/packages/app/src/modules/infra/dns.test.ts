import { addressesOf, stateOf, zonesBehind, zonesNotListed } from './dns';
import { groupByOwner } from './infra';
import { Dns, DnsName } from './types';

const answered = (...answers: (string[] | undefined)[]): DnsName => ({
  zone: 'lab.example',
  name: 'nas.lab.example',
  description: '',
  check: false,
  answers: answers.map((addresses, i) => ({ server: `dns${i}`, addresses })),
});

it('compares the answers of the DNS servers', () => {
  const text = (n: DnsName) => stateOf(n, undefined).text;
  const [a, b] = [['192.0.2.1'], ['192.0.2.2']];
  expect(text(answered(a, a))).toBe('In DNS');
  expect(text(answered(a, undefined))).toBe('In DNS');
  expect(text(answered(a, b))).toBe('The DNS servers answer differently');
  expect(text(answered(a, []))).toBe('The DNS servers answer differently');
  expect(text(answered([], []))).toBe('Not in DNS');
  expect(text(answered(undefined, undefined))).toBe('No DNS server answers');
  expect(text({ ...answered(a, a), check: true })).toBe('Checking…');
  expect(addressesOf(answered(a, b))).toEqual(['192.0.2.1', '192.0.2.2']);
});

it('knows which zones are old', () => {
  const dns = (listedSerial: number): Dns => ({
    names: [],
    zones: [
      {
        name: 'lab.example',
        listedSerial,
        servers: [
          { name: 'new', serial: 8 },
          { name: 'old', serial: 6 },
          { name: 'silent' },
        ],
      },
    ],
  });
  expect(zonesBehind(dns(8), 'old')).toEqual(['lab.example']);
  expect(zonesBehind(dns(8), 'new')).toEqual([]);
  expect(zonesBehind(dns(8), 'silent')).toEqual([]);
  expect(zonesNotListed(dns(8))).toEqual([]);
  expect(zonesNotListed(dns(7))).toEqual(['lab.example']);
});

it('groups databases by owner', () => {
  const database = (name: string, owner: string, ready = true) => ({
    name,
    owner,
    cluster: 'main',
    ready,
  });
  expect(
    groupByOwner([
      database('b1', 'b'),
      database('a1', 'a'),
      database('b2', 'b', false),
    ]),
  ).toEqual([
    { owner: 'a', cluster: 'main', names: ['a1'], ready: true },
    { owner: 'b', cluster: 'main', names: ['b1', 'b2'], ready: false },
  ]);
});
