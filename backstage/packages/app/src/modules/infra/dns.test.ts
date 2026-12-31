import { toNameRows, zonesBehind } from './dns';
import { groupByOwner } from './infra';
import { Dns, DnsRecord } from './types';

const record = (name: string, serial: number): DnsRecord => ({
  id: name,
  zone: 'lab.example',
  name,
  type: 'A',
  value: '192.0.2.1',
  description: '',
  check: true,
  serial,
  updatedAt: '',
});
const dns: Dns = {
  records: [record('@', 5), record('nas', 7)],
  zones: [
    {
      name: 'lab.example',
      serial: 8,
      servers: [
        { name: 'new', serial: 8 },
        { name: 'old', serial: 6 },
        { name: 'silent' },
      ],
    },
  ],
};

it('knows which servers do not have a change yet', () => {
  expect(
    toNameRows(dns, undefined).map(r => [r.fullName, r.waitingFor]),
  ).toEqual([
    ['lab.example', []],
    ['nas.lab.example', ['old']],
  ]);
  expect(zonesBehind(dns, 'old')).toEqual(['lab.example']);
  expect(zonesBehind(dns, 'new')).toEqual([]);
  expect(zonesBehind(dns, 'silent')).toEqual([]);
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
