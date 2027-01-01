import { toAlerts, toHosts } from './monitoring';

const host = (nodename: string, value = 1) => ({
  metric: { nodename, instance: `${nodename}:9100` },
  value,
});

it('joins what is known about each host', () => {
  const series = (nodename: string) => ({
    metric: { nodename },
    points: [[1, 50]] as [number, number][],
  });
  expect(
    toHosts([series('b'), series('a')], [series('a')], [host('b', 7)], []),
  ).toEqual([
    { name: 'a', cpu: [[1, 50]], memory: [[1, 50]] },
    { name: 'b', cpu: [[1, 50]], memory: [], disk: 7 },
  ]);
});

it('lists only firing alerts, by the name of the thing', () => {
  const alert = (state: string, labels: Record<string, string>) => ({
    state,
    labels: { alertname: 'X', ...labels },
    activeAt: '2026-01-01T00:00:00Z',
  });
  const found = toAlerts(
    [
      alert('firing', { instance: 'a:9100', job: 'node' }),
      alert('firing', { instance: 'http://x', service: 'glance' }),
      alert('firing', { instance: 'c:1', job: 'ceph' }),
      alert('pending', { instance: 'a:9100' }),
    ],
    [host('a')],
  );
  expect(found.map(a => a.on)).toEqual(['a', 'glance', 'ceph c:1']);
});
