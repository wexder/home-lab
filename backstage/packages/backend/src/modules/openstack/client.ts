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
};

export type Volume = {
  id: string;
  name: string;
  status: string;
  size: number;
  volume_type: string;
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

/** Every project the user has a role in, with its VMs and volumes. */
export async function listProjects(
  credentials: Credentials,
): Promise<Project[]> {
  const { token } = await login(credentials);
  const { projects } = await (
    await call(`${credentials.authUrl}/v3/auth/projects`, {
      headers: { 'X-Auth-Token': token },
    })
  ).json();
  return Promise.all(
    projects.map(async ({ id, name }: { id: string; name: string }) => {
      const scoped = await login(credentials, id);
      const headers = { 'X-Auth-Token': scoped.token };
      const nova = endpoint(scoped.body, ['compute']);
      const cinder = endpoint(scoped.body, ['block-storage', 'volumev3']);
      const cinderUrl = cinder.endsWith(id) ? cinder : `${cinder}/${id}`;
      const [servers, volumes] = await Promise.all([
        call(`${nova}/servers/detail`, {
          // From 2.47 on a server carries its flavor's vCPUs and RAM. Only for
          // Nova: Cinder rejects a version header for another service.
          headers: { ...headers, 'OpenStack-API-Version': 'compute 2.47' },
        }).then(r => r.json()),
        call(`${cinderUrl}/volumes/detail`, { headers }).then(r => r.json()),
      ]);
      return {
        id,
        name,
        servers: servers.servers,
        volumes: volumes.volumes,
      };
    }),
  );
}
