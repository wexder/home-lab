import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { kubernetesApiRef } from '@backstage/plugin-kubernetes-react';
import { useEffect } from 'react';
import useAsyncFn from 'react-use/esm/useAsyncFn';
import useInterval from 'react-use/esm/useInterval';
import { ArgoApp, Pod } from './health';

const CLUSTER = 'home-lab';
const REFRESH_MS = 60 * 1000;
// The backend only lists by label selector; this one matches every app.
const ALL_APPS = encodeURIComponent('!backstage-matches-everything');

/** Separate results: one source being down must not hide the other. */
export type ClusterState = {
  argo: PromiseSettledResult<ArgoApp[]>;
  pods: PromiseSettledResult<Pod[]>;
  at: Date;
};

// The widgets of the home page load at the same time and share one answer.
let shared: { since: number; state: Promise<ClusterState> } | undefined;

async function json(response: Response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Argo CD apps and pods, read again every minute; undefined at first. */
export function useClusterState(): ClusterState | undefined {
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const kubernetesApi = useApi(kubernetesApiRef);

  const [{ value }, refresh] = useAsyncFn(async () => {
    if (!shared || Date.now() - shared.since > REFRESH_MS / 2) {
      const load = async (): Promise<ClusterState> => {
        const [argo, pods] = await Promise.allSettled([
          discoveryApi
            .getBaseUrl('backstage-community-argocd')
            .then(url =>
              fetch(
                `${url}/argoInstance/${CLUSTER}/applications/selector/${ALL_APPS}`,
              ),
            )
            .then(json)
            .then(body => {
              // An empty list means a broken answer, not a healthy cluster.
              if (!body.items?.length) {
                throw new Error('no applications returned');
              }
              return body.items as ArgoApp[];
            }),
          kubernetesApi
            .proxy({ clusterName: CLUSTER, path: '/api/v1/pods' })
            .then(json)
            .then(body => body.items as Pod[]),
        ]);
        return { argo, pods, at: new Date() };
      };
      shared = { since: Date.now(), state: load() };
    }
    return shared.state;
  }, [discoveryApi, fetch, kubernetesApi]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useInterval(() => {
    if (!document.hidden) refresh();
  }, REFRESH_MS);

  return value;
}
