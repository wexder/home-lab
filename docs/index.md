# Home-lab cluster

A Talos Linux Kubernetes cluster (v1.32) running as VMs on the OpenStack lab
(project `kubernetes`), managed entirely through GitOps: ArgoCD deploys what
is on the `feature/rework-to-nix` branch of this repository.

| Node | Role | Notes |
|---|---|---|
| k8s-cp-1..3 | control plane | etcd, one per R420 host |
| k8s-worker-1..2 | worker | |
| k8s-gpu-1 | worker | RX 580 passed through (tower02), `/dev/dri` for Jellyfin |

## Building blocks

- **GitOps:** ArgoCD (`office-kubernetes/argocd/`). Two ApplicationSets turn
  every directory under `office-kubernetes/helm/` and
  `office-kubernetes/kustomize/` into an Application, with automated sync,
  prune and self-heal. See [Apps](apps.md).
- **Ingress:** Gateway API. The gateway `web` in `gateway-system` (Cilium)
  serves `*.k8s.local-k8s.tech`; each app adds an
  `HTTPRoute`.
- **Storage:**
  - `freenas-iscsi-csi`: iSCSI volumes on TrueNAS (democratic-csi), for app
    state (ReadWriteOnce).
  - Media is mounted directly over NFS from TrueNAS.
- **Databases:** CloudNativePG cluster `main-psql` (namespace `postgres`);
  apps get a `Database` resource there. Also a Percona MySQL cluster and
  Valkey.
- **Secrets:** Sealed Secrets (controller `sealed-secrets-controller` in
  namespace `sealed-secrets`). Only sealed secrets are committed.
- **Developer portal:** Backstage, see [Backstage](backstage.md).
