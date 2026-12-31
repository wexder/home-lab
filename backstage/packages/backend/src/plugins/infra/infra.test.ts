import { cached } from '.';
import { judge } from './checks';
import { parseInventory } from './inventory';
import { findDatabaseServers, listRoutes, toGiB } from './kubernetes';

const now = Date.parse('2026-12-31T00:00:00Z');
const expires = (days: number) =>
  new Date(now + days * 86_400_000).toISOString();

describe('judge', () => {
  it.each([
    [200, 60, 'ok'],
    [302, 60, 'ok'],
    [401, 60, 'ok'],
    [404, 60, 'ok'],
    [400, 60, 'warning'],
    [502, 60, 'error'],
    [200, 5, 'warning'],
  ])('HTTP %s, certificate for %s days: %s', (status, days, level) => {
    expect(
      judge({ status, certificateExpires: expires(days) }, now).level,
    ).toBe(level);
  });
});

it('converts Kubernetes sizes to GiB', () => {
  expect(toGiB('10Gi')).toBe(10);
  expect(toGiB('512Mi')).toBe(0.5);
  expect(toGiB('1Ti')).toBe(1024);
  expect(toGiB('1073741824')).toBe(1);
  expect(toGiB(undefined)).toBeUndefined();
});

it('lists every host name of a route', async () => {
  const get = async () => ({
    items: [
      {
        metadata: { namespace: 'media' },
        spec: {
          hostnames: ['a.example', 'b.example'],
          rules: [{ backendRefs: [{ name: 'radarr' }] }],
        },
      },
      { metadata: { namespace: 'x' }, spec: {} },
    ],
  });
  expect(await listRoutes(get)).toEqual([
    { name: 'a.example', namespace: 'media', service: 'radarr' },
    { name: 'b.example', namespace: 'media', service: 'radarr' },
  ]);
});

it('finds database servers by their image', () => {
  const workload = (name: string, image: string, replicas = 1) => ({
    metadata: { name, namespace: 'x' },
    spec: { replicas, template: { spec: { containers: [{ image }] } } },
    status: { readyReplicas: replicas },
  });
  const found = findDatabaseServers([
    workload('mysql', 'percona/percona-server:8.4.8-8.1'),
    workload('cache', 'docker.io/valkey/valkey:9.0@sha256:abc'),
    workload('operator', 'percona/percona-server-mysql-operator:1.1.0'),
    workload('proxy', 'percona/haproxy:2.8'),
    workload('off', 'redis:8', 0),
  ]);
  expect(found.map(s => [s.name, s.engine, s.version])).toEqual([
    ['mysql', 'MySQL (Percona)', '8.4.8-8.1'],
    ['cache', 'Valkey', '9.0'],
  ]);
});

describe('parseInventory', () => {
  it('works without an inventory', () => {
    expect(parseInventory(undefined)).toEqual({
      vlans: [],
      devices: [],
      zones: [],
    });
  });

  it('does not repeat the text in its error', () => {
    expect(() => parseInventory('secret-address')).toThrow(
      'homelab.inventory is not valid JSON',
    );
  });
});

it('shares an answer for a minute, but not an error', async () => {
  let time = 0;
  const load = jest
    .fn()
    .mockRejectedValueOnce(new Error('down'))
    .mockResolvedValue('up');
  const read = cached(load, () => time);
  await expect(read()).rejects.toThrow('down');
  expect(await read()).toBe('up');
  expect(await read()).toBe('up');
  expect(load).toHaveBeenCalledTimes(2);
  time = 61_000;
  await read();
  expect(load).toHaveBeenCalledTimes(3);
  read.clear();
  await read();
  expect(load).toHaveBeenCalledTimes(4);
});
