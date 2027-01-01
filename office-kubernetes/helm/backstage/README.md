# Backstage

Own Backstage app (source: `backstage/` in this repo), deployed with the
upstream chart. Login: guest only (LAN).

## Image

`.github/workflows/backstage.yaml` builds `backstage/` on every push that
touches it, pushes `ghcr.io/wexder/backstage:<sha>` and `:latest`, and commits
the new tag into `values.yaml`; Argo CD rolls it out.

The ghcr.io package must be **public** (the cluster pulls without a secret):
after the first build, GitHub → Packages → backstage → Package settings →
Change visibility → Public.

Local build: `docker build -t backstage:dev backstage/`.
Local run: `cd backstage && yarn install && yarn start` (Node 24).

## What it reads

| Integration | Access |
|---|---|
| Kubernetes plugin + ingestor (one Component per workload, System = namespace) | ServiceAccount `backstage`, ClusterRole `view` (no Secrets) plus read on CRDs, nodes, gateways, routes and CNPG databases — `templates/rbac.yaml` |
| Argo CD plugin | local account `backstage` (apiKey only, `role:readonly`) — `office-kubernetes/argocd/argocd-{cm,rbac-cm}.yaml` |
| Database | CNPG `main-psql`, one database per plugin (`kustomize/postgres/databases/backstage.yaml`): **a new backend plugin needs its `backstage_plugin_<id>` database there first**, or the backend does not start |

## Argo CD token (once, after the argocd account change is synced)

```bash
office-kubernetes/helm/backstage/argocd-token.sh
```

It asks for the admin password and uses ArgoCD's REST API through the
gateway. The `argocd` CLI does not work there (its gRPC-web login gets a
404), and `kubectl port-forward` drops after the first reset connection.

Commit and push the SealedSecret, then restart Backstage
(`kubectl -n backstage rollout restart deploy/backstage`): the env var is
optional, so the pod ran without it until now.

## GitHub token (catalog, TechDocs, templates)

Backstage reads `catalog-info.yaml`, `docs/` and `backstage-templates/` from
GitHub and opens pull requests from the "New app" template. Create a
fine-grained token (repository access: only `wexder/home-lab`; permissions:
Contents and Pull requests read/write), then:

```bash
office-kubernetes/helm/backstage/github-token.sh
```

Commit and push `templates/github-token.yaml`, then restart Backstage. Without
the token the public repo is still read anonymously (60 requests/hour), but
templates cannot open pull requests.

## OpenStack login (VMs and volumes in the catalog)

`openstack-login.sh` gives the read-only OpenStack user `portal` a new password
and seals it into `templates/openstack-login.yaml`. Commit, push, restart
Backstage. Without the Secret the catalog just has no OpenStack entities.

## Grafana token (page Monitoring)

`grafana-token.sh` (it says where to create the token) seals a token of a
service account with the role Viewer into `templates/grafana-token.yaml`.
Commit, push, restart Backstage. Without the Secret the page is empty.

## Inventory (VLANs, devices, DNS names)

`inventory.sh <datacenter-lab>/portal/inventory.json` seals it into
`templates/inventory.yaml`. Commit, push, restart Backstage. Without the Secret
the pages show only what the cluster and OpenStack know.

## GitHub login

Without the Secret `backstage-github-login` anyone who reaches the page is a
guest with full rights. To require a GitHub login, create an OAuth app and run
`github-login.sh` (the script says how), then commit, push and restart
Backstage. The Secret switches guest access off at the same time. Only GitHub
users with a `User` in `/catalog-info.yaml` get in. To go back, delete
`templates/github-login.yaml`, push and restart.

## Patched ingestor

`.yarn/patches/@terasky-backstage-plugin-kubernetes-ingestor-*.patch`: the
ingestor names StatefulSets, DaemonSets and CronJobs "Statefulset" etc., so
they never got a `backstage.io/kubernetes-label-selector` and their
Kubernetes tab stayed empty. Check whether a newer release fixes it before
upgrading (`KubernetesDataProvider`, the `kind:` fallback); then drop the patch.
