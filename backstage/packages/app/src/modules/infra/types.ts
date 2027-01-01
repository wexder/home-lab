/** Answers of the backend plugin "infra" (packages/backend/src/plugins). */
export type Section<T> = { data?: T; error?: string };

export type Server = {
  id: string;
  entity: string;
  name: string;
  status: string;
  vcpus?: number;
  /** GiB */
  ram?: number;
  host?: string;
  addresses: { network: string; address: string; floating: boolean }[];
};

export type OpenStack = {
  projects: {
    name: string;
    servers: Server[];
    volumes: {
      id: string;
      name: string;
      size: number;
      type: string;
      status: string;
      server?: string;
    }[];
  }[];
  networks: {
    project: string;
    networks: {
      id: string;
      name: string;
      external: boolean;
      subnets: { cidr: string; gateway: string | null; dns: string[] }[];
      router?: { name: string; nat: boolean };
    }[];
    loadBalancers: {
      id: string;
      name: string;
      address: string;
      floatingIp?: string;
      status: string;
    }[];
    floatingIps: { address: string; target: string | null; status: string }[];
  }[];
};

export type Kubernetes = {
  gateways: {
    name: string;
    namespace: string;
    address?: string;
    ready: boolean;
  }[];
  loadBalancers: {
    name: string;
    namespace: string;
    address?: string;
    ports: number[];
  }[];
  routes: { name: string; namespace: string; service?: string }[];
  nodes: {
    name: string;
    ready: boolean;
    controlPlane: boolean;
    version: string;
    os: string;
  }[];
  volumes: {
    name: string;
    namespace: string;
    size?: number;
    storageClass?: string;
    bound: boolean;
  }[];
  databases: {
    name: string;
    owner: string;
    cluster?: string;
    ready: boolean;
  }[];
  databaseServers: {
    name: string;
    namespace: string;
    engine: string;
    version?: string;
    instances: number;
    ready: number;
  }[];
  certificates: {
    name: string;
    namespace: string;
    names: string[];
    ready: boolean;
    expires?: string;
  }[];
};

export type InfraState = {
  vlans: {
    id?: number;
    name: string;
    cidr: string;
    gateway?: string;
    purpose: string;
  }[];
  openstack: Section<OpenStack>;
  kubernetes: Section<Kubernetes>;
  at: string;
};

export type NameCheck = {
  name: string;
  description: string;
  namespace?: string;
  watch: boolean;
  addresses: string[];
  status?: number;
  certificateExpires?: string;
  level: 'ok' | 'warning' | 'error';
  problem?: string;
};

export type Device = {
  name: string;
  kind: 'host' | 'network' | 'storage' | 'dns' | 'management';
  description: string;
  address: string;
  entity?: string;
  up: boolean;
};

export type DnsName = {
  zone: string;
  /** Full name. */
  name: string;
  description: string;
  /** Somebody asks https://<name>/, see NameCheck. */
  check: boolean;
  /** Without addresses the server did not answer. */
  answers: { server: string; addresses?: string[] }[];
};

export type Dns = {
  names: DnsName[];
  zones: {
    name: string;
    /** Serial of the zone when the list of names was written. */
    listedSerial: number;
    /** Without a serial the server did not answer. */
    servers: { name: string; serial?: number }[];
  }[];
};

/** Unix time in seconds, and the value. */
export type Point = [number, number];

export type HostUsage = {
  name: string;
  /** Percent, over the last 24 hours. */
  cpu: Point[];
  memory: Point[];
  /** Percent of the root disk. */
  disk?: number;
  /** Hottest sensor in °C. */
  temperature?: number;
};

export type Alert = {
  name: string;
  severity?: string;
  /** Host, service or address. */
  on: string;
  summary?: string;
  since: string;
};

export type Monitoring = Section<{
  hosts: HostUsage[];
  services: { name: string; up: boolean; available?: number }[];
  alerts: Alert[];
  dashboards: { uid: string; title: string; url: string }[];
}> & {
  /** False without a token for Grafana. */
  configured: boolean;
};

export type InfraChecks = {
  names: NameCheck[];
  devices: Device[];
  error?: string;
  at: string;
};
