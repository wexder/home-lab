import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { useEffect } from 'react';
import useAsyncFn from 'react-use/esm/useAsyncFn';
import useInterval from 'react-use/esm/useInterval';
import { Dns, InfraChecks, InfraState, Monitoring } from './types';

const REFRESH_MS = 60 * 1000;

/** Read again every minute. A failed refresh keeps the last answer. */
function useInfra<T>(path: string) {
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const [{ value, error }, refresh] = useAsyncFn(async (): Promise<T> => {
    const response = await fetch(
      `${await discoveryApi.getBaseUrl('infra')}/${path}`,
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }, [discoveryApi, fetch, path]);

  useEffect(() => {
    refresh();
  }, [refresh]);
  useInterval(() => {
    if (!document.hidden) refresh();
  }, REFRESH_MS);

  return { value, error };
}

/** What the DNS servers answer. */
export const useDns = () => useInfra<Dns>('dns');

/** Alerts, load of the hosts and dashboards, from Grafana. */
export const useMonitoring = () => useInfra<Monitoring>('monitoring');

/** VMs, networks, volumes and databases. */
export const useInfraState = () => useInfra<InfraState>('state');

/** Which devices and DNS names answer; takes a few seconds. */
export const useInfraChecks = () => useInfra<InfraChecks>('checks');
