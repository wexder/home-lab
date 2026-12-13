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
| Kubernetes plugin + ingestor (one Component per workload, System = namespace) | ServiceAccount `backstage`, ClusterRole `view` (no Secrets) plus read on CRDs — `templates/rbac.yaml` |
| Argo CD plugin | local account `backstage` (apiKey only, `role:readonly`) — `office-kubernetes/argocd/argocd-{cm,rbac-cm}.yaml` |
| Database | CNPG `main-psql`, one database per plugin (`kustomize/postgres/databases/backstage.yaml`): **a new backend plugin needs its `backstage_plugin_<id>` database there first**, or the backend does not start |

## Argo CD token (once, after the argocd account change is synced)

```bash
argocd login argocd.k8s.local-k8s.tech --grpc-web --username admin
argocd account generate-token --account backstage --grpc-web | tr -d '\n' \
  | kubectl create secret generic backstage-argocd -n backstage \
      --from-file=ARGOCD_AUTH_TOKEN=/dev/stdin --dry-run=client -o yaml \
  | kubeseal --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller -o yaml \
  > office-kubernetes/helm/backstage/templates/argocd-token.yaml
```

Commit and push the SealedSecret, then restart Backstage
(`kubectl -n backstage rollout restart deploy/backstage`): the env var is
optional, so the pod ran without it until now.
