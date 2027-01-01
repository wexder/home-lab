/** Reads Prometheus through Grafana, with a token of the role Viewer. */

export type Sample = { metric: Record<string, string>; value: number };
export type Series = {
  metric: Record<string, string>;
  /** Unix time in seconds, and the value. */
  points: [number, number][];
};
type PrometheusAlert = {
  labels: Record<string, string>;
  annotations?: Record<string, string>;
  state: string;
  activeAt: string;
};

const HISTORY_S = 24 * 60 * 60;
const STEP_S = 15 * 60;

const BY_HOST =
  '* on(instance) group_left(nodename) node_uname_info{job="node"}';
const CPU = `(100 * (1 - avg by(instance)(rate(node_cpu_seconds_total{job="node",mode="idle"}[5m])))) ${BY_HOST}`;
const MEMORY = `(100 * (1 - node_memory_MemAvailable_bytes{job="node"} / node_memory_MemTotal_bytes{job="node"})) ${BY_HOST}`;
const DISK = `(100 * (1 - node_filesystem_avail_bytes{job="node",mountpoint="/"} / node_filesystem_size_bytes{job="node",mountpoint="/"})) ${BY_HOST}`;
// Some sensors report nonsense when nothing is connected.
const TEMPERATURE = `max by(nodename)(((node_hwmon_temp_celsius{job="node"} > -50) < 150) ${BY_HOST})`;

export class Grafana {
  private prometheus?: Promise<string>;

  constructor(private readonly url: string, private readonly token: string) {}

  private async get(path: string, params: Record<string, string> = {}) {
    const response = await fetch(
      `${this.url}${path}?${new URLSearchParams(params)}`,
      {
        headers: { Authorization: `Bearer ${this.token}` },
        // Never send the token to the login page or another host.
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      throw new Error(`Grafana answers ${response.status} for ${path}`);
    }
    return response.json();
  }

  private findPrometheus(): Promise<string> {
    if (!this.prometheus) {
      this.prometheus = this.get('/api/datasources').then(found => {
        const sources: { type: string; uid: string }[] = found;
        const source = sources.find(s => s.type === 'prometheus');
        if (!source) throw new Error('Grafana has no Prometheus');
        return source.uid;
      });
      this.prometheus.catch(() => {
        this.prometheus = undefined;
      });
    }
    return this.prometheus;
  }

  private async askPrometheus(path: string, params?: Record<string, string>) {
    const uid = await this.findPrometheus();
    const { data } = await this.get(
      `/api/datasources/proxy/uid/${uid}/api/v1/${path}`,
      params,
    );
    return data;
  }

  async query(query: string): Promise<Sample[]> {
    const { result } = await this.askPrometheus('query', { query });
    return result.map((r: any) => ({
      metric: r.metric,
      value: Number(r.value[1]),
    }));
  }

  async history(query: string, now = Date.now()): Promise<Series[]> {
    const end = Math.floor(now / 1000);
    const { result } = await this.askPrometheus('query_range', {
      query,
      start: String(end - HISTORY_S),
      end: String(end),
      step: String(STEP_S),
    });
    return result.map((r: any) => ({
      metric: r.metric,
      points: r.values.map(([t, v]: [number, string]) => [t, Number(v)]),
    }));
  }

  async alerts(): Promise<PrometheusAlert[]> {
    return (await this.askPrometheus('alerts')).alerts;
  }

  async dashboards() {
    const found: { uid: string; title: string; url: string }[] = await this.get(
      '/api/search',
      { type: 'dash-db' },
    );
    return found.map(({ uid, title, url }) => ({
      uid,
      title,
      url: `${this.url}${url}`,
    }));
  }
}

/** One row per host, from answers that each know only one thing of it. */
export function toHosts(
  cpu: Series[],
  memory: Series[],
  disk: Sample[],
  temperature: Sample[],
) {
  const names = [...cpu, ...memory, ...disk].map(s => s.metric.nodename);
  const pointsOf = (all: Series[], name: string) =>
    all.find(s => s.metric.nodename === name)?.points ?? [];
  const valueOf = (all: Sample[], name: string) =>
    all.find(s => s.metric.nodename === name)?.value;
  return [...new Set(names)].sort().map(name => ({
    name,
    cpu: pointsOf(cpu, name),
    memory: pointsOf(memory, name),
    disk: valueOf(disk, name),
    temperature: valueOf(temperature, name),
  }));
}

/** Firing alerts, with a name for the thing instead of its address. */
export function toAlerts(alerts: PrometheusAlert[], hosts: Sample[]) {
  return alerts
    .filter(a => a.state === 'firing')
    .map(({ labels, annotations, activeAt }) => {
      const host = hosts.find(h => h.metric.instance === labels.instance);
      return {
        name: labels.alertname,
        severity: labels.severity,
        on:
          labels.service ??
          host?.metric.nodename ??
          [labels.job, labels.instance].filter(Boolean).join(' '),
        summary: annotations?.summary,
        since: activeAt,
      };
    })
    .sort((a, b) => b.since.localeCompare(a.since));
}

export async function readMonitoring(grafana: Grafana) {
  const [cpu, memory, disk, temperature, up, uptime, alerts, names, boards] =
    await Promise.all([
      grafana.history(CPU),
      grafana.history(MEMORY),
      grafana.query(DISK),
      grafana.query(TEMPERATURE),
      grafana.query('min by(service)(probe_success)'),
      grafana.query('100 * min by(service)(avg_over_time(probe_success[24h]))'),
      grafana.alerts(),
      grafana.query('node_uname_info{job="node"}'),
      grafana.dashboards(),
    ]);
  return {
    hosts: toHosts(cpu, memory, disk, temperature),
    services: up
      .map(({ metric, value }) => ({
        name: metric.service ?? 'unknown',
        up: value === 1,
        /** Percent of the last 24 hours. */
        available: uptime.find(u => u.metric.service === metric.service)?.value,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    alerts: toAlerts(alerts, names),
    dashboards: boards,
  };
}
