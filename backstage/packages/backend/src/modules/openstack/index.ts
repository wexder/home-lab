import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import {
  catalogProcessingExtensionPoint,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { listNetworks, listProjects, readCredentials } from './client';
import { toEntities } from './entities';

/**
 * OpenStack projects, VMs, volumes and networks as catalog entities, read with
 * the "portal" user (role reader). Off unless `openstack.username` is set.
 */
export default createBackendModule({
  pluginId: 'catalog',
  moduleId: 'openstack',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, logger, scheduler }) {
        const openstack = config.getOptionalConfig('openstack');
        const credentials = readCredentials(config);
        if (!openstack || !credentials) {
          logger.info('OpenStack is not configured, skipping its entities');
          return;
        }
        const mapping = {
          hosts: openstack.getOptionalStringArray('hosts') ?? [],
          volumeTypes:
            openstack.getOptional<Record<string, string>>('volumeTypes') ?? {},
          usedBy: openstack.getOptional<Record<string, string>>('usedBy') ?? {},
          loadBalancers:
            openstack.getOptional<Record<string, string>>('loadBalancers') ??
            {},
        };

        const refresh = async (connection: EntityProviderConnection) => {
          // On an error nothing is applied: the catalog keeps the last state.
          const [projects, networks] = await Promise.all([
            listProjects(credentials),
            listNetworks(credentials),
          ]);
          const entities = toEntities(projects, networks, mapping);
          await connection.applyMutation({
            type: 'full',
            entities: entities.map(entity => ({
              entity,
              locationKey: 'openstack',
            })),
          });
          logger.info(`Read ${entities.length} entities from OpenStack`);
        };

        catalog.addEntityProvider({
          getProviderName: () => 'openstack',
          connect: async connection => {
            await scheduler.scheduleTask({
              id: 'openstack-refresh',
              frequency: { minutes: 5 },
              timeout: { minutes: 2 },
              initialDelay: { seconds: 15 },
              fn: async () => {
                try {
                  await refresh(connection);
                } catch (error) {
                  logger.warn(`Cannot read OpenStack: ${error}`);
                }
              },
            });
          },
        });
      },
    });
  },
});
