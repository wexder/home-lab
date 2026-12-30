import { Entity } from '@backstage/catalog-model';
import { groupApps } from './AppsWidget';

const app = (name: string, group?: string, type = 'app'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    annotations: group ? { 'home-lab/group': group } : {},
    links: [{ url: `https://${name}.example`, type }],
  },
});

describe('groupApps', () => {
  it('groups and sorts, with "Other" last', () => {
    const groups = groupApps([
      app('zed'),
      app('sonarr', 'Media'),
      app('jellyfin', 'Media'),
      app('n8n', 'Tools'),
    ]);
    expect(groups.map(g => [g.name, g.apps.map(a => a.title)])).toEqual([
      ['Media', ['jellyfin', 'sonarr']],
      ['Tools', ['n8n']],
      ['Other', ['zed']],
    ]);
  });

  it('skips entities without an app link', () => {
    const noLinks = app('db');
    delete noLinks.metadata.links;
    expect(groupApps([noLinks, app('repo', 'Tools', 'source')])).toEqual([]);
  });
});
