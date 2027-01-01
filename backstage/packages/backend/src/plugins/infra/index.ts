import {
  coreServices,
  createBackendPlugin,
  LoggerService,
} from '@backstage/backend-plugin-api';
import Router from 'express-promise-router';
import {
  listNetworks,
  listProjects,
  readCredentials,
} from '../../modules/openstack/client';
import { findHost, nameServers } from '../../modules/openstack/entities';
import { checkName, checkPort } from './checks';
import { fullName, readDns } from './dns';
import { parseInventory } from './inventory';
import { getInCluster, listRoutes, readCluster } from './kubernetes';
import { Grafana, readMonitoring } from './monitoring';

const CACHE_MS = 60_000;

/** Everyone who looks within a minute gets the same answer. */
export function cached<T>(load: () => Promise<T>, now = Date.now) {
  let last: { since: number; value: Promise<T> } | undefined;
  return () => {
    if (!last || now() - last.since > CACHE_MS) {
      last = { since: now(), value: load() };
      // Do not keep an error.
      last.value.catch(() => {
        last = undefined;
      });
    }
    return last.value;
  };
}

/** One source being down must not hide the others. */
async function section<T>(
  name: string,
  logger: LoggerService,
  load: () => Promise<T>,
): Promise<{ data?: T; error?: string }> {
  try {
    return { data: await load() };
  } catch (error) {
    logger.warn(`Cannot read ${name}: ${error}`);
    return { error: `Cannot read ${name}` };
  }
}

/** Read-only API behind the pages Machines, Network, DNS, Storage, Databases and Monitoring. */
export default createBackendPlugin({
  pluginId: 'infra',
  register(reg) {
    reg.registerInit({
      deps: {
        config: coreServices.rootConfig,
        http: coreServices.httpRouter,
        logger: coreServices.logger,
      },
      async init({ config, http, logger }) {
        const inventory = parseInventory(
          config.getOptionalString('homelab.inventory'),
        );
        const credentials = readCredentials(config);
        const hosts = config.getOptionalStringArray('openstack.hosts') ?? [];

        const readOpenStack = async () => {
          if (!credentials) throw new Error('no login configured');
          const [projects, networks] = await Promise.all([
            listProjects(credentials),
            listNetworks(credentials),
          ]);
          const entityNames = nameServers(projects);
          return {
            networks,
            projects: projects.map(({ id, name, servers, volumes }) => ({
              name,
              servers: servers.map(server => ({
                id: server.id,
                entity: `resource:default/${entityNames.get(server.id)}`,
                name: server.name,
                status: server.status,
                vcpus: server.flavor.vcpus,
                ram: server.flavor.ram && server.flavor.ram / 1024,
                host: findHost(id, server.hostId, hosts),
                addresses: Object.entries(server.addresses ?? {}).flatMap(
                  ([network, list]) =>
                    list.map(a => ({
                      network,
                      address: a.addr,
                      floating: a['OS-EXT-IPS:type'] === 'floating',
                    })),
                ),
              })),
              volumes: volumes.map(volume => ({
                id: volume.id,
                name: volume.name,
                size: volume.size,
                type: volume.volume_type,
                status: volume.status,
                server: servers.find(server =>
                  server['os-extended-volumes:volumes_attached']?.some(
                    v => v.id === volume.id,
                  ),
                )?.name,
              })),
            })),
          };
        };

        const state = cached(async () => {
          const [openstack, kubernetes] = await Promise.all([
            section('OpenStack', logger, readOpenStack),
            section('Kubernetes', logger, () => readCluster(getInCluster)),
          ]);
          return {
            vlans: inventory.vlans,
            openstack,
            kubernetes,
            at: new Date().toISOString(),
          };
        });

        const checks = cached(async () => {
          const routes = await section('the routes', logger, () =>
            listRoutes(getInCluster),
          );
          const names = [
            ...(routes.data ?? []).map(route => ({
              name: route.name,
              description: `${route.namespace}/${route.service ?? '?'}`,
              namespace: route.namespace,
              watch: true,
            })),
            ...inventory.zones.flatMap(zone =>
              zone.records
                .filter(r => r.check)
                .map(r => ({
                  name: fullName(zone.name, r.name),
                  description: r.description,
                  watch: true,
                })),
            ),
          ];
          const [checkedNames, devices] = await Promise.all([
            Promise.all(
              names.map(async n => ({ ...n, ...(await checkName(n.name)) })),
            ),
            Promise.all(
              inventory.devices.map(async d => ({
                ...d,
                up: await checkPort(d.address, d.port),
              })),
            ),
          ]);
          return {
            names: checkedNames,
            devices,
            error: routes.error,
            at: new Date().toISOString(),
          };
        });

        const dns = cached(() =>
          readDns(
            inventory.zones,
            inventory.devices.filter(d => d.kind === 'dns'),
          ),
        );

        const grafanaUrl = config.getOptionalString('homelab.grafana.url');
        const grafanaToken = config.getOptionalString('homelab.grafana.token');
        const grafana =
          grafanaUrl && grafanaToken
            ? new Grafana(grafanaUrl, grafanaToken)
            : undefined;
        const monitoring = cached(async () => ({
          configured: !!grafana,
          ...(grafana &&
            (await section('Grafana', logger, () => readMonitoring(grafana)))),
        }));

        // These need a login: that is the default of Backstage's router.
        const router = Router();
        router.get('/state', async (_, res) => {
          res.json(await state());
        });
        router.get('/checks', async (_, res) => {
          res.json(await checks());
        });
        router.get('/dns', async (_, res) => {
          res.json(await dns());
        });
        router.get('/monitoring', async (_, res) => {
          res.json(await monitoring());
        });
        http.use(router);
      },
    });
  },
});
