import { createHash, timingSafeEqual } from 'node:crypto';
import type {
  HttpAuthService,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError } from '@backstage/errors';
import express from 'express';
import Router from 'express-promise-router';
import { fullName, readSerial, RecordStore } from './records';

/** The DNS servers read their zones here, with a token instead of a login. */
export const ZONE_FILES = '/dns/zones';

const digest = (text: string) => createHash('sha256').update(text).digest();

export function isToken(
  header: string | undefined,
  token: string | undefined,
): boolean {
  return (
    !!token &&
    !!header &&
    timingSafeEqual(digest(header), digest(`Bearer ${token}`))
  );
}

type Options = {
  store: RecordStore;
  servers: { name: string; address: string }[];
  token?: string;
  httpAuth: HttpAuthService;
  logger: LoggerService;
  onChange: () => void;
};

export function dnsRouter({
  store,
  servers,
  token,
  httpAuth,
  logger,
  onChange,
}: Options) {
  const router = Router();
  router.use(express.json());

  router.get(`${ZONE_FILES}/:zone`, async (req, res) => {
    if (!isToken(req.header('authorization'), token)) {
      throw new NotAllowedError('Wrong token');
    }
    res.type('text/plain').send(await store.file(req.params.zone));
  });

  router.get('/dns', async (_, res) => {
    const [zones, records] = await Promise.all([
      store.zones(),
      store.records(),
    ]);
    res.json({
      records,
      zones: await Promise.all(
        zones.map(async ({ name, serial }) => ({
          name,
          serial,
          servers: await Promise.all(
            servers.map(async server => ({
              name: server.name,
              serial: await readSerial(server.address, name),
            })),
          ),
        })),
      ),
    });
  });

  const userOf = async (req: express.Request) =>
    (await httpAuth.credentials(req, { allow: ['user'] })).principal
      .userEntityRef;

  router.post('/dns/records', async (req, res) => {
    const user = await userOf(req);
    const id = await store.add(req.body, user);
    logger.info(`${user} added a DNS name`, { id });
    onChange();
    res.status(201).json({ id });
  });

  router.put('/dns/records/:id', async (req, res) => {
    const user = await userOf(req);
    await store.change(req.params.id, req.body, user);
    logger.info(`${user} changed a DNS name`, { id: req.params.id });
    onChange();
    res.status(204).end();
  });

  router.delete('/dns/records/:id', async (req, res) => {
    const user = await userOf(req);
    const record = await store.remove(req.params.id);
    if (record) {
      const name = fullName(record.zone, record.name);
      logger.info(`${user} deleted the DNS name ${name}`);
      onChange();
    }
    res.status(204).end();
  });

  return router;
}
