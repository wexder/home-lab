#!/usr/bin/env bash
# Run from the home-lab repo root, with kubectl pointing at the home-lab
# cluster (kubeseal fetches the controller's certificate through it).
# Creates templates/grafana-token.yaml: Backstage's Grafana token, sealed.
#
# Token: Grafana (as admin) -> Administration -> Users and access ->
#   Service accounts -> Add service account: name "backstage", role Viewer,
#   then "Add service account token".
set -euo pipefail
url=${GRAFANA_URL:-https://grafana.office.local-k8s.tech}
read -rsp "Grafana token: " token; echo
[ -n "$token" ] || { echo "empty token" >&2; exit 1; }
permissions=$(curl -sf -H @<(printf 'Authorization: Bearer %s' "$token") \
  "$url/api/access-control/user/permissions") ||
  { echo "Grafana does not accept the token" >&2; exit 1; }
if jq -e 'has("dashboards:write") or has("datasources:write")' >/dev/null <<<"$permissions"; then
  echo "this token can do more than view: give the service account the role Viewer" >&2
  exit 1
fi
printf %s "$token" \
  | kubectl create secret generic backstage-grafana -n backstage \
      --from-file=GRAFANA_TOKEN=/dev/stdin --dry-run=client -o yaml \
  | kubeseal --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller -o yaml \
  > office-kubernetes/helm/backstage/templates/grafana-token.yaml
echo "written office-kubernetes/helm/backstage/templates/grafana-token.yaml"
