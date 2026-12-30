# Backstage

<https://backstage.k8s.local-k8s.tech> (guest login, LAN only).

- **Catalog:** one Component per workload in the cluster, grouped into a
  System per namespace (Kubernetes ingestor; operator and system namespaces
  are left out). Tabs: Kubernetes (pods, logs, events) and ArgoCD (sync and
  health).
- **Create:** software templates from `backstage-templates/`.
- **Docs:** this site, built from `docs/` and `mkdocs.yml` (TechDocs).

The image is built from `backstage/` by GitHub Actions and pushed to
`ghcr.io/wexder/backstage`; the workflow then updates the tag in
`office-kubernetes/helm/backstage/values.yaml`. Deployment details, tokens
and the patched ingestor: `office-kubernetes/helm/backstage/README.md`.

## What is in the portal

- **Home:** the lab in numbers, search, what needs attention (Argo CD health, pods that are not ready),
  the apps, links. Checked every minute while the page is open.
- **Apps:** the apps people use, with status, version, needs and parts.
- **Everything (catalog):** all workloads from the cluster, databases and storage
  (`catalog/platform.yaml`), VMs and volumes from OpenStack (every 5 minutes,
  read-only user `portal`).
- **Create:** templates that open a pull request on home-lab: New app, New
  database (on `main-psql`, with a sealed password), New scheduled job.

A VM's host comes from comparing its `hostId` with the names in
`openstack.hosts` (Helm values). A new OpenStack host needs its name there and
a `host-<name>` in `catalog/platform.yaml`.

Colors and fonts: `backstage/packages/app/src/modules/theme/` (light and dark,
chosen in Settings or by the system).
