# Apps

ArgoCD creates one Application per directory, named after the directory and
deployed into the namespace of the same name:

| Directory | Kind | ApplicationSet |
|---|---|---|
| `office-kubernetes/helm/<name>/` | Helm chart (wrapper chart with `values.yaml`) | `helm-apps` |
| `office-kubernetes/kustomize/<name>/` | plain manifests with `kustomization.yaml` | `kustomize-apps` |

Both sync automatically with prune and self-heal: a merged change is live
within ArgoCD's poll interval (about 3 minutes), and a deleted directory
removes the app.

## Conventions

- One namespace per app, created by the app itself (`namespace.yaml`).
- Label workloads `app: <name>`; Backstage's Kubernetes tab finds pods
  through the workload's labels.
- Expose HTTP apps with an `HTTPRoute` on the gateway `web`
  (`<name>.k8s.local-k8s.tech`).
- State on `freenas-iscsi-csi` volumes; use `strategy: Recreate` for a
  Deployment with such a volume (one writer at a time).
- Secrets only as `SealedSecret`:

  ```bash
  kubectl create secret generic <name> -n <ns> --from-literal=KEY=value \
    --dry-run=client -o yaml \
    | kubeseal --controller-namespace sealed-secrets \
        --controller-name sealed-secrets-controller -o yaml > sealed-secret.yaml
  ```
