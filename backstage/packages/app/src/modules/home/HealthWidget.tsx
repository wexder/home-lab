import {
  Link,
  Progress,
  StatusError,
  StatusOK,
  StatusWarning,
} from '@backstage/core-components';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { kubernetesApiRef } from '@backstage/plugin-kubernetes-react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import useAsyncFn from 'react-use/esm/useAsyncFn';
import useInterval from 'react-use/esm/useInterval';
import { useEffect } from 'react';
import { findArgoProblems, findPodProblems } from './health';

const CLUSTER = 'home-lab';
const ARGOCD_URL = 'https://argocd.k8s.local-k8s.tech/applications/argocd';
const REFRESH_MS = 60 * 1000;
// The backend only lists by label selector; this one matches every app.
const ALL_APPS = encodeURIComponent('!backstage-matches-everything');

async function json(response: Response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** What is broken right now, from Argo CD and from the pods themselves. */
export const HealthWidget = () => {
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const kubernetesApi = useApi(kubernetesApiRef);

  // Separate results: one source being down must not hide the other.
  const [{ value }, refresh] = useAsyncFn(async () => {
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
          if (!body.items?.length) throw new Error('no applications returned');
          return findArgoProblems(body.items);
        }),
      kubernetesApi
        .proxy({ clusterName: CLUSTER, path: '/api/v1/pods' })
        .then(json)
        .then(body => findPodProblems(body.items, Date.now())),
    ]);
    return { argo, pods, at: new Date() };
  }, [discoveryApi, fetch, kubernetesApi]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useInterval(() => {
    if (!document.hidden) refresh();
  }, REFRESH_MS);

  if (!value) return <Progress />;
  const { argo, pods, at } = value;
  const allGood =
    argo.status === 'fulfilled' &&
    pods.status === 'fulfilled' &&
    !argo.value.unhealthy.length &&
    !pods.value.length;

  return (
    <>
      {allGood && <StatusOK>Everything is running</StatusOK>}
      {argo.status === 'rejected' && (
        <StatusError>Cannot read ArgoCD: {String(argo.reason)}</StatusError>
      )}
      {pods.status === 'rejected' && (
        <StatusError>Cannot read the pods: {String(pods.reason)}</StatusError>
      )}
      {argo.status === 'fulfilled' &&
        argo.value.unhealthy.map(({ name, status }) => (
          <Box key={name} mb={0.5}>
            <StatusError>
              <Link to={`${ARGOCD_URL}/${name}`}>{name}</Link>: {status}
            </StatusError>
          </Box>
        ))}
      {pods.status === 'fulfilled' &&
        pods.value.map(p => (
          <Box key={`${p.namespace}/${p.name}`} mb={0.5}>
            <StatusWarning>
              {p.namespace}/{p.name}: {p.reason}
              {p.restarts > 0 && `, ${p.restarts} restarts`}
            </StatusWarning>
          </Box>
        ))}
      {argo.status === 'fulfilled' && argo.value.outOfSync.length > 0 && (
        <Typography variant="body2" color="textSecondary">
          Differs from git:{' '}
          {argo.value.outOfSync.map((name, i) => (
            <span key={name}>
              {i > 0 && ', '}
              <Link to={`${ARGOCD_URL}/${name}`}>{name}</Link>
            </span>
          ))}
        </Typography>
      )}
      <Typography variant="caption" color="textSecondary">
        Checked {at.toLocaleTimeString()}
      </Typography>
    </>
  );
};
