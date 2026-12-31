import {
  Link,
  Progress,
  StatusError,
  StatusOK,
  StatusWarning,
} from '@backstage/core-components';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import { findInfraProblems } from '../infra/infra';
import { useInfraChecks } from '../infra/useInfra';
import { findArgoProblems, findPodProblems } from './health';
import { useClusterState } from './useClusterState';

const ARGOCD_URL = 'https://argocd.k8s.local-k8s.tech/applications/argocd';

/** What is broken right now: apps, pods, devices and names. */
export const HealthWidget = () => {
  const value = useClusterState();
  const infra = useInfraChecks();
  if (!value) return <Progress />;
  const { argo, pods, at } = value;
  const argoProblems =
    argo.status === 'fulfilled' ? findArgoProblems(argo.value) : undefined;
  const podProblems =
    pods.status === 'fulfilled'
      ? findPodProblems(pods.value, at.getTime())
      : undefined;
  const infraProblems = infra.value && findInfraProblems(infra.value);
  const allGood =
    argoProblems?.unhealthy.length === 0 &&
    podProblems?.length === 0 &&
    infraProblems?.length === 0;

  return (
    <>
      {allGood && <StatusOK>Everything is running</StatusOK>}
      {argo.status === 'rejected' && (
        <StatusError>Cannot read ArgoCD: {String(argo.reason)}</StatusError>
      )}
      {pods.status === 'rejected' && (
        <StatusError>Cannot read the pods: {String(pods.reason)}</StatusError>
      )}
      {infra.error && (
        <StatusError>
          Cannot check devices and names: {String(infra.error)}
        </StatusError>
      )}
      {infraProblems?.map(({ name, problem, level }) => {
        const Status = level === 'error' ? StatusError : StatusWarning;
        return (
          <Box key={name} mb={0.5}>
            <Status>
              <Link to={name.includes('.') ? '/dns' : '/machines'}>{name}</Link>
              : {problem}
            </Status>
          </Box>
        );
      })}
      {argoProblems?.unhealthy.map(({ name, status }) => (
        <Box key={name} mb={0.5}>
          <StatusError>
            <Link to={`${ARGOCD_URL}/${name}`}>{name}</Link>: {status}
          </StatusError>
        </Box>
      ))}
      {podProblems?.map(p => (
        <Box key={`${p.namespace}/${p.name}`} mb={0.5}>
          <StatusWarning>
            {p.namespace}/{p.name}: {p.reason}
            {p.restarts > 0 && `, ${p.restarts} restarts`}
          </StatusWarning>
        </Box>
      ))}
      {!!argoProblems?.outOfSync.length && (
        <Typography variant="body2" color="textSecondary">
          Differs from git:{' '}
          {argoProblems.outOfSync.map((name, i) => (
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
