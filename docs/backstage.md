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
