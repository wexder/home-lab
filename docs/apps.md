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

## How an app shows up in Backstage

Every Deployment, StatefulSet and so on becomes a component by itself.
Annotations on the workload (its own `metadata`, not the pod template, so
nothing restarts) describe it:

```yaml
metadata:
  annotations:
    terasky.backstage.io/title: Jellyfin
    terasky.backstage.io/description: Watch films and series
    terasky.backstage.io/links: '[{"url": "https://jellyfin.k8s.local-k8s.tech", "title": "Open Jellyfin", "type": "app"}]'
    home-lab/group: Media
```

A link with `"type": "app"` puts the app on the home page, under the heading
in `home-lab/group`. Backstage only reads changed annotations of an app it
already knows after a restart
(`kubectl -n backstage rollout restart deploy/backstage`).

Not for charts that copy these annotations into the pod or hash their values
into it (n8n, NetBox, Garage, LibGen): the app would restart. Those are fixed
links in `backstage/app-config.yaml` (`home-page-widget:home/toolkit`).

Some charts restart the app for new annotations. Describe such an app in
`backstage/packages/app/src/modules/apps/apps.ts` (`DESCRIBED_HERE`) instead.

## The Apps page

One card per app: status, image tag, what it needs (see below)
and its parts, which are the other workloads in its namespace. Parts are left
out when several apps share a namespace. The complete table is under
"Everything".

## Logo and status

The logo is found by the app's title in `backstage/packages/app/src/icons/`
(see the README there); without one the tile shows the first letter. The dot is
green when a pod of the workload is ready, yellow while it starts, red when none
runs and grey when the state cannot be read.

## What an app depends on

Backstage finds these by looking at the cluster every five minutes:

- volumes on TrueNAS (`cluster-volumes`) and media shares (`media-shares`), from
  what the workload mounts;
- the web gateway, from the `HTTPRoute`s.

Databases cannot be seen from outside the app. `catalog/platform.yaml` lists
them with the apps that use them; the template "New database" adds the app
there. When an app starts using one in another way, add its component
(`<workload>-<namespace>`) to `dependencyOf`.

Open one of them in Backstage (e.g. PostgreSQL) to see everything that breaks
with it.
