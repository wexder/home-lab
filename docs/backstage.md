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
- **DNS:** the names of the lab, to add, change and delete; whether they answer
  and whether each DNS server has the last change.
- **Storage:** volumes of apps and VMs.
- **Databases:** PostgreSQL databases by owner, and all database servers.
- **Everything (catalog):** all workloads from the cluster; hosts, network
  devices, DNS and databases (`catalog/platform.yaml`); VMs, volumes, networks
  and load balancers from OpenStack (every 5 minutes, read-only user `portal`).
- **Create:** templates that open a pull request on home-lab: New app, New
  database (on `main-psql`, with a sealed password), New scheduled job.

A VM's host comes from comparing its `hostId` with the names in
`openstack.hosts` (Helm values). A new OpenStack host needs its name there and
a `host-<name>` in `catalog/platform.yaml`.

## DNS

The records are in Backstage's database (`backstage_plugin_infra`) and are
edited on the page DNS. Every change raises the serial of its zone. The DNS
servers fetch the zone files from `/api/infra/dns/zones/<zone>` with a token
(`dns-token.sh`) and keep the last ones when Backstage is down; the module for
that is `portal/dns-sync.nix` in the datacenter-lab repository.

Names of apps come from their `HTTPRoute` and need no record. A website behind
Caddy on the DNS VM needs a site there as well as a record here.

## Devices and VLANs

Everything no API knows (VLANs, devices to check) is in `portal/inventory.json` of the
datacenter-lab repository, because this repository is public and must not
have internal addresses. After a change there:

```bash
office-kubernetes/helm/backstage/inventory.sh ~/path/to/datacenter-lab/portal/inventory.json
```

Commit and push the sealed file, then restart Backstage. The `zones` in it are
only what a zone starts with when Backstage does not know it yet.

The checks run in the Backstage pod while someone has a page open, at most once
a minute. A name is fine when it answers over HTTPS with a valid certificate
and no error; a device when its main port accepts a connection.

Colors and fonts: `backstage/packages/app/src/modules/theme/` (light and dark,
chosen in Settings or by the system).
