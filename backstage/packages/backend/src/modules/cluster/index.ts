import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import {
  catalogProcessingExtensionPoint,
  EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { getInCluster } from '../../plugins/infra/kubernetes';
import { findLinks } from './links';

/** Shared storage and the gateway as catalog entities, linked to their users. */
export default createBackendModule({
  pluginId: 'catalog',
  moduleId: 'cluster-links',
  register(reg) {
    reg.registerInit({
      deps: {
        catalog: catalogProcessingExtensionPoint,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        scheduler: coreServices.scheduler,
      },
      async init({ catalog, config, logger, scheduler }) {
        if (!process.env.KUBERNETES_SERVICE_HOST) {
          logger.info('Not in a cluster, skipping the links of its workloads');
          return;
        }
        // The ingestor makes no Components for these.
        const excluded =
          config.getOptionalStringArray(
            'kubernetesIngestor.components.excludedNamespaces',
          ) ?? [];

        const refresh = async (connection: EntityProviderConnection) => {
          const entities = await findLinks(getInCluster, excluded);
          await connection.applyMutation({
            type: 'full',
            entities: entities.map(entity => ({
              entity,
              locationKey: 'cluster-links',
            })),
          });
        };

        catalog.addEntityProvider({
          getProviderName: () => 'cluster-links',
          connect: async connection => {
            await scheduler.scheduleTask({
              id: 'cluster-links-refresh',
              frequency: { minutes: 5 },
              timeout: { minutes: 2 },
              initialDelay: { seconds: 15 },
              fn: async () => {
                try {
                  await refresh(connection);
                } catch (error) {
                  // Nothing was applied: the catalog keeps the last state.
                  logger.warn(`Cannot read the workloads: ${error}`);
                }
              },
            });
          },
        });
      },
    });
  },
});
