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

- **Home:** the lab in numbers, search, what needs attention (Argo CD health, pods that are not ready, devices and names that do not answer),
  the apps, links. Checked every minute while the page is open.
- **Apps:** the apps people use, with status, version, needs and parts.
- **Machines:** the hosts with the VMs on them, all VMs with size, addresses and
  the Kubernetes node they run, and the other devices with an address.
- **Network:** VLANs, networks of the VMs, floating IPs and certificates.
- **DNS:** the names of the lab, what each DNS server answers for them, and
  whether something is there. Read-only.
- **Storage:** volumes of apps and VMs.
- **Databases:** PostgreSQL databases by owner, and all database servers.
- **Monitoring:** firing alerts, load of the hosts over 24 hours, service checks
  and links to the dashboards. Read from Prometheus through Grafana with a token
  that can only view (`grafana-token.sh`). Alerts also show on the home page.
- **Everything (catalog):** all workloads from the cluster; hosts, network
  devices, DNS and databases (`catalog/platform.yaml`); VMs, volumes, networks
  and load balancers from OpenStack (every 5 minutes, read-only user `portal`).
- **Create:** templates that open a pull request on home-lab: New app, New
  database (on `main-psql`, with a sealed password), New scheduled job.

A VM's host comes from comparing its `hostId` with the names in
`openstack.hosts` (Helm values). A new OpenStack host needs its name there and
a `host-<name>` in `catalog/platform.yaml`.

## DNS

The zones are in the NixOS configuration of the DNS servers and are changed only
there. The page DNS asks each server for the names listed under `zones` in the
inventory (below) and shows what it answers. When a server has a higher serial
than the inventory, the page says that new names may be missing: add them there
and set the new `serial`.

Names of apps come from their `HTTPRoute` and need no record.

## Devices and VLANs

Everything no API knows (VLANs, devices to check) is in `portal/inventory.json` of the
datacenter-lab repository, because this repository is public and must not
have internal addresses. After a change there:

```bash
office-kubernetes/helm/backstage/inventory.sh ~/path/to/datacenter-lab/portal/inventory.json
```

Commit and push the sealed file, then restart Backstage.

The checks run in the Backstage pod while someone has a page open, at most once
a minute. A name is fine when it answers over HTTPS with a valid certificate
and no error; a device when its main port accepts a connection.

Colors and fonts: `backstage/packages/app/src/modules/theme/` (light and dark,
chosen in Settings or by the system).
