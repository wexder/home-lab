import { Level } from './parts';
import { HostUsage, Point } from './types';

export function last(points: Point[]): number | undefined {
  return points[points.length - 1]?.[1];
}

export function percent(value: number | undefined, digits = 0): string {
  return value === undefined ? '–' : `${value.toFixed(digits)} %`;
}

export function degrees(value: number | undefined): string {
  return value === undefined ? '–' : `${Math.round(value)} °C`;
}

export function describeLoad({ cpu, memory, temperature }: HostUsage): string {
  return [
    `CPU ${percent(last(cpu))}`,
    `memory ${percent(last(memory))}`,
    ...(temperature === undefined ? [] : [degrees(temperature)]),
  ].join(', ');
}

/** Same limits as the alert rules in Prometheus. */
export function judgeHost({ memory, disk }: HostUsage): {
  level: Level;
  text: string;
} {
  if ((last(memory) ?? 0) > 90) {
    return { level: 'warning', text: 'Little memory left' };
  }
  if ((disk ?? 0) > 85) {
    return { level: 'warning', text: 'Little disk space left' };
  }
  return { level: 'ok', text: 'OK' };
}

/** Not rounded up to 100 when something failed. */
export function describeAvailability(value: number | undefined): string {
  if (value === undefined) return '–';
  return value === 100
    ? '100 %'
    : `${(Math.floor(value * 10) / 10).toFixed(1)} %`;
}
