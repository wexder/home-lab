import { Config } from '@backstage/config';

/** Read-only OpenStack API access for one user in all its projects. */
export type Credentials = {
  authUrl: string;
  username: string;
  password: string;
};

export type Server = {
  id: string;
  name: string;
  status: string;
  hostId: string;
  flavor: { vcpus?: number; ram?: number };
  'os-extended-volumes:volumes_attached'?: { id: string }[];
  /** By network name. */
  addresses?: Record<string, { addr: string; 'OS-EXT-IPS:type'?: string }[]>;
};

export type Volume = {
  id: string;
  name: string;
  status: string;
  size: number;
  volume_type: string;
};

export type Network = {
  id: string;
  name: string;
  external: boolean;
  subnets: { cidr: string; gateway: string | null; dns: string[] }[];
  /** Way out of the network; NAT is off when the subnet is routed. */
  router?: { name: string; nat: boolean };
};

export type LoadBalancer = {
  id: string;
  name: string;
  address: string;
  floatingIp?: string;
  status: string;
};

export type FloatingIp = {
  address: string;
  target: string | null;
  status: string;
  description: string;
};

/** Networks of one project; "external" is shared by all of them. */
export type ProjectNetworks = {
  project: string;
  networks: Network[];
  loadBalancers: LoadBalancer[];
  floatingIps: FloatingIp[];
};

export type Project = {
  id: string;
  name: string;
  servers: Server[];
  volumes: Volume[];
};

const TIMEOUT_MS = 20_000;

async function call(url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Only the path: the body of an auth error can repeat what was sent.
  if (!response.ok) {
    throw new Error(
      `OpenStack ${new URL(url).pathname}: HTTP ${response.status}`,
    );
  }
  return response;
}

async function login(
  { authUrl, username, password }: Credentials,
  id?: string,
) {
  const response = await call(`${authUrl}/v3/auth/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth: {
        identity: {
          methods: ['password'],
          password: {
            user: { name: username, domain: { name: 'Default' }, password },
          },
        },
        scope: id ? { project: { id } } : 'unscoped',
      },
    }),
  });
  const token = response.headers.get('X-Subject-Token');
  if (!token) throw new Error('OpenStack login returned no token');
  return { token, body: await response.json() };
}

function endpoint(body: any, types: string[]): string {
  for (const type of types) {
    const service = body.token.catalog.find((s: any) => s.type === type);
    const url = service?.endpoints.find((e: any) => e.interface === 'public');
    if (url) return url.url.replace(/\/$/, '');
  }
  throw new Error(`OpenStack catalog has no ${types.join('/')} endpoint`);
}

type Scope = {
  id: string;
  name: string;
  /** GET on a service of the project. */
  get(types: string[], path: string, headers?: object): Promise<any>;
};

/** Logs in to every project the user has a role in. */
async function openProjects(credentials: Credentials): Promise<Scope[]> {
  const { token } = await login(credentials);
  const { projects } = await (
    await call(`${credentials.authUrl}/v3/auth/projects`, {
      headers: { 'X-Auth-Token': token },
    })
  ).json();
  return Promise.all(
    projects.map(async ({ id, name }: { id: string; name: string }) => {
      const scoped = await login(credentials, id);
      return {
        id,
        name,
        get: async (types: string[], path: string, headers = {}) => {
          let url = endpoint(scoped.body, types);
          // Cinder wants the project in the path; not every catalog has it.
          if (types.includes('block-storage') && !url.endsWith(id)) {
            url += `/${id}`;
          }
          const response = await call(`${url}${path}`, {
            headers: { 'X-Auth-Token': scoped.token, ...headers },
          });
          return response.json();
        },
      };
    }),
  );
}

/** Every project the user has a role in, with its VMs and volumes. */
export async function listProjects(
  credentials: Credentials,
): Promise<Project[]> {
  const projects = await openProjects(credentials);
  return Promise.all(
    projects.map(async ({ id, name, get }) => {
      const [{ servers }, { volumes }] = await Promise.all([
        // From 2.47 on a server carries its flavor's vCPUs and RAM. Only for
        // Nova: Cinder rejects a version header for another service.
        get(['compute'], '/servers/detail', {
          'OpenStack-API-Version': 'compute 2.47',
        }),
        get(['block-storage', 'volumev3'], '/volumes/detail'),
      ]);
      return { id, name, servers, volumes };
    }),
  );
}

/** Networks, load balancers and floating IPs of every project. */
export async function listNetworks(
  credentials: Credentials,
): Promise<ProjectNetworks[]> {
  const projects = await openProjects(credentials);
  return Promise.all(
    projects.map(async ({ name: project, get }) => {
      const list = async (path: string, key: string) =>
        (await get(['network'], `/v2.0/${path}`))[key];
      const [networks, subnets, routers, ports, ips, { loadbalancers }] =
        await Promise.all([
          list('networks', 'networks'),
          list('subnets', 'subnets'),
          list('routers', 'routers'),
          list('ports?device_owner=network:router_interface', 'ports'),
          list('floatingips', 'floatingips'),
          get(['load-balancer'], '/v2.0/lbaas/loadbalancers'),
        ]);
      return {
        project,
        networks: networks.map((network: any) => {
          const port = ports.find((p: any) => p.network_id === network.id);
          const router = routers.find((r: any) => r.id === port?.device_id);
          return {
            id: network.id,
            name: network.name,
            external: network['router:external'],
            subnets: subnets
              .filter((s: any) => s.network_id === network.id)
              .map((s: any) => ({
                cidr: s.cidr,
                gateway: s.gateway_ip,
                dns: s.dns_nameservers,
              })),
            ...(router && {
              router: {
                name: router.name,
                nat: router.external_gateway_info?.enable_snat ?? false,
              },
            }),
          };
        }),
        loadBalancers: loadbalancers.map((lb: any) => ({
          id: lb.id,
          name: lb.name,
          address: lb.vip_address,
          floatingIp: ips.find((ip: any) => ip.port_id === lb.vip_port_id)
            ?.floating_ip_address,
          status: lb.operating_status,
        })),
        floatingIps: ips.map((ip: any) => ({
          address: ip.floating_ip_address,
          target: ip.fixed_ip_address,
          status: ip.status,
          description: ip.description,
        })),
      };
    }),
  );
}

/** `openstack` in app-config; undefined when no user is set. */
export function readCredentials(config: Config): Credentials | undefined {
  const openstack = config.getOptionalConfig('openstack');
  const username = openstack?.getOptionalString('username');
  if (!openstack || !username) return undefined;
  return {
    authUrl: openstack.getString('authUrl').replace(/\/$/, ''),
    username,
    password: openstack.getString('password'),
  };
}
