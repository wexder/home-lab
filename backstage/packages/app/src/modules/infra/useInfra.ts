import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { useCallback, useEffect } from 'react';
import useAsyncFn from 'react-use/esm/useAsyncFn';
import useInterval from 'react-use/esm/useInterval';
import { Dns, InfraChecks, InfraState, RecordInput } from './types';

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

  return { value, error, refresh };
}

/** Names with their DNS servers, and how to change them. */
export function useDns(onChange: () => void) {
  const discoveryApi = useApi(discoveryApiRef);
  const { fetch } = useApi(fetchApiRef);
  const { value, error, refresh } = useInfra<Dns>('dns');

  const send = useCallback(
    async (method: string, id?: string, body?: RecordInput) => {
      const url = `${await discoveryApi.getBaseUrl('infra')}/dns/records`;
      const response = await fetch(id ? `${url}/${id}` : url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      if (!response.ok) {
        const answer = await response.json().catch(() => undefined);
        throw new Error(answer?.error?.message ?? `HTTP ${response.status}`);
      }
      await refresh();
      onChange();
    },
    [discoveryApi, fetch, refresh, onChange],
  );

  return {
    value,
    error,
    save: (input: RecordInput, id?: string) =>
      send(id ? 'PUT' : 'POST', id, input),
    remove: (id: string) => send('DELETE', id),
  };
}

/** VMs, networks, volumes and databases. */
export const useInfraState = () => useInfra<InfraState>('state');

/** Which devices and DNS names answer; takes a few seconds. */
export const useInfraChecks = () => useInfra<InfraChecks>('checks');
