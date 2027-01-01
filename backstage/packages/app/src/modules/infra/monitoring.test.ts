import { describeAvailability, describeLoad, judgeHost } from './monitoring';
import { HostUsage } from './types';

const host = (memory: number, disk?: number): HostUsage => ({
  name: 'a',
  cpu: [
    [1, 90],
    [2, 12.4],
  ],
  memory: [[2, memory]],
  disk,
});

it('describes the load of now', () => {
  expect(describeLoad(host(40))).toBe('CPU 12 %, memory 40 %');
  expect(describeLoad({ ...host(40), cpu: [], temperature: 54.6 })).toBe(
    'CPU –, memory 40 %, 55 °C',
  );
});

it('warns with the limits of the alerts', () => {
  expect(judgeHost(host(90, 85)).level).toBe('ok');
  expect(judgeHost(host(91)).text).toBe('Little memory left');
  expect(judgeHost(host(40, 86)).text).toBe('Little disk space left');
});

it('does not hide a short outage', () => {
  expect(describeAvailability(99.99)).toBe('99.9 %');
  expect(describeAvailability(100)).toBe('100 %');
});
