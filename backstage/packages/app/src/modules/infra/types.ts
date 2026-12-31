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

export type RecordInput = {
  zone: string;
  /** Without the zone; "@" is the zone itself. */
  name: string;
  type: 'A' | 'CNAME';
  value: string;
  description: string;
  check: boolean;
};

export type DnsRecord = RecordInput & {
  id: string;
  warning?: string;
  serial: number;
  updatedBy?: string;
  updatedAt: string;
};

export type Dns = {
  records: DnsRecord[];
  zones: {
    name: string;
    serial: number;
    /** Without a serial the server did not answer. */
    servers: { name: string; serial?: number }[];
  }[];
};

export type InfraChecks = {
  names: NameCheck[];
  devices: Device[];
  error?: string;
  at: string;
};
