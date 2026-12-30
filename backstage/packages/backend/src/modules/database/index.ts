import {
  coreServices,
  createBackendModule,
} from '@backstage/backend-plugin-api';
import { scaffolderActionsExtensionPoint } from '@backstage/plugin-scaffolder-node';
import { createDatabaseAction } from './action';

const DEFAULT_CERT_URL =
  'http://sealed-secrets-controller.sealed-secrets.svc.cluster.local:8080/v1/cert.pem';

export default createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'homelab-database',
  register(reg) {
    reg.registerInit({
      deps: {
        scaffolder: scaffolderActionsExtensionPoint,
        config: coreServices.rootConfig,
      },
      async init({ scaffolder, config }) {
        const url =
          config.getOptionalString('sealedSecrets.certUrl') ?? DEFAULT_CERT_URL;
        scaffolder.addActions(
          createDatabaseAction(async () => {
            const response = await fetch(url, {
              signal: AbortSignal.timeout(10_000),
            });
            if (!response.ok) {
              throw new Error(`Sealed Secrets: HTTP ${response.status}`);
            }
            return response.text();
          }),
        );
      },
    });
  },
});
