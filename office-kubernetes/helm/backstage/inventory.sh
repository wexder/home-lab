#!/usr/bin/env bash
# Seals the inventory of the lab (VLANs, devices, first DNS records) for Backstage into
# templates/inventory.yaml. It has internal addresses, so the source is not in
# this public repository but in datacenter-lab, portal/inventory.json. Its
# format: backstage/packages/backend/src/plugins/infra/inventory.ts.
#
#   ./inventory.sh ~/path/to/datacenter-lab/portal/inventory.json
#
# Then commit, push and restart Backstage. Needs jq, kubectl (current context:
# home-lab) and kubeseal.
set -euo pipefail

inventory=${1:?usage: $0 <inventory.json>}
out=$(cd "$(dirname "$0")" && pwd)/templates/inventory.yaml

value=$(jq -ce 'select(.vlans and .devices and .zones)' "$inventory") || {
  echo "$inventory: not JSON with vlans, devices and zones" >&2
  exit 1
}
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
{
  echo "# VLANs, devices and DNS names of the lab, see inventory.sh"
  printf %s "$value" |
    kubectl create secret generic backstage-inventory -n backstage \
      --from-file=HOMELAB_INVENTORY=/dev/stdin --dry-run=client -o yaml |
    kubeseal --format yaml ${SEAL_CERT:+--cert "$SEAL_CERT"} \
      --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller
} >"$tmp"
cat "$tmp" >"$out"
echo "written: $out"
