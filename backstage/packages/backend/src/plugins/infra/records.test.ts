import knex from 'knex';
import { isToken } from './dns';
import { RecordStore, renderZone } from './records';

const seed = {
  name: 'lab.example',
  serial: 7,
  nameServers: ['ns1'],
  records: [
    {
      name: '@',
      type: 'A' as const,
      value: '192.0.2.1',
      description: '',
      check: false,
      warning: 'important',
    },
  ],
};
const input = {
  zone: 'lab.example',
  name: 'nas',
  type: 'A',
  value: '192.0.2.2',
};

describe('RecordStore', () => {
  // TEST_PG: connection string of an empty PostgreSQL, instead of SQLite.
  const db = process.env.TEST_PG
    ? knex({ client: 'pg', connection: process.env.TEST_PG })
    : knex({
        client: 'better-sqlite3',
        connection: ':memory:',
        useNullAsDefault: true,
      });
  let store: RecordStore;
  beforeEach(async () => {
    await db.schema.dropTableIfExists('dns_records');
    await db.schema.dropTableIfExists('dns_zones');
    store = await RecordStore.create(db, [seed]);
  });
  afterAll(() => db.destroy());

  const serial = async () => (await store.zones())[0].serial;

  it('adds, changes and deletes a name, each with a new serial', async () => {
    const id = await store.add(
      { ...input, name: ' NAS ', check: true },
      'user:default/me',
    );
    expect(await serial()).toBe(8);
    expect((await store.records()).find(r => r.id === id)).toMatchObject({
      name: 'nas',
      check: true,
      serial: 8,
      updatedBy: 'user:default/me',
    });

    await store.change(id, { ...input, value: '192.0.2.3' }, 'user:default/me');
    expect(await store.file('lab.example')).toBe(
      renderZone({ name: 'lab.example', serial: 9, nameServers: ['ns1'] }, [
        { name: '@', type: 'A', value: '192.0.2.1' },
        { name: 'nas', type: 'A', value: '192.0.2.3' },
      ]),
    );

    await store.remove(id);
    await store.remove(id);
    expect(await serial()).toBe(10);
    expect(await store.records()).toHaveLength(1);
  });

  it('keeps edits, and warnings, over a restart', async () => {
    const [root] = await store.records();
    await store.change(root.id, { ...input, name: '@' }, 'me');
    store = await RecordStore.create(db, [seed]);
    expect(await store.records()).toMatchObject([
      { value: '192.0.2.2', warning: 'important' },
    ]);
    expect(await serial()).toBe(8);
  });

  it.each([
    [{ value: 'nas' }, 'IPv4'],
    [{ value: '192.0.2.2\nevil IN A 192.0.2.9' }, 'IPv4'],
    [{ name: 'a b' }, 'letters'],
    [{ name: '' }, 'letters'],
    [{ name: 'x\n@' }, 'letters'],
    [{ name: '*', check: true }, 'cannot be checked'],
    [{ name: '@' }, 'already exists'],
    [{ zone: 'other.example' }, 'one of the zones'],
    [{ type: 'CNAME', value: 'nas.lab.example.' }, 'itself'],
    [{ type: 'CNAME', value: 'a.example ; x' }, 'host name'],
    [{ type: 'CNAME', name: '@', value: 'a.example' }, 'needs an address'],
  ])('refuses %j and changes nothing', async (change, message) => {
    await expect(store.add({ ...input, ...change }, 'me')).rejects.toThrow(
      message,
    );
    expect(await serial()).toBe(7);
  });

  it('allows wildcards, other names and deep names', async () => {
    await store.add({ ...input, name: '*.apps' }, 'me');
    await store.add(
      { ...input, name: 'www', type: 'CNAME', value: 'a.example.' },
      'me',
    );
    const lines = (await store.file('lab.example')).split('\n');
    expect(lines).toContain('*.apps IN A 192.0.2.2');
    expect(lines).toContain('www IN CNAME a.example.');
  });
});

it('accepts only the right token', () => {
  expect(isToken('Bearer abc', 'abc')).toBe(true);
  expect(isToken('Bearer abd', 'abc')).toBe(false);
  expect(isToken(undefined, 'abc')).toBe(false);
  expect(isToken('Bearer ', undefined)).toBe(false);
  expect(isToken('Bearer ', '')).toBe(false);
});
