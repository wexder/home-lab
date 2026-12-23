# Adding an app

## With Backstage (recommended)

In Backstage open **Create → New app** and fill in name, image and port, and
optionally a persistent volume. The template opens a pull request that adds
`office-kubernetes/kustomize/<name>/` with:

- `namespace.yaml`, `deployment.yaml`, `service.yaml` (port 80 → the
  container port), `route.yaml` (`<name>.k8s.local-k8s.tech`),
- `pvc.yaml` if a volume was asked for (iSCSI, `freenas-iscsi-csi`).

Review and merge the pull request; the `kustomize-apps` ApplicationSet picks
up the new directory, and the app shows up in Backstage's catalog by itself.

## By hand

Copy an existing app, e.g. `office-kubernetes/kustomize/kavita/`, rename
everything, commit and push. For a Helm chart, create
`office-kubernetes/helm/<name>/` with a `Chart.yaml` that depends on the
upstream chart and a `values.yaml`.
