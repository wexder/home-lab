#!/usr/bin/env bash
# Creates templates/dns-token.yaml: the token with which the DNS servers fetch
# their zones from Backstage. A new random one each time; nobody sees it. Then
# commit, push, restart Backstage and give the new token to the DNS servers.
# Needs kubectl (current context: home-lab), kubeseal and openssl.
set -euo pipefail

out=$(cd "$(dirname "$0")" && pwd)/templates/dns-token.yaml
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
openssl rand -hex 32 | tr -d '\n' |
  kubectl create secret generic backstage-dns -n backstage \
    --from-file=DNS_TOKEN=/dev/stdin --dry-run=client -o yaml |
  kubeseal --format yaml ${SEAL_CERT:+--cert "$SEAL_CERT"} \
    --controller-namespace sealed-secrets \
    --controller-name sealed-secrets-controller >"$tmp"
cat "$tmp" >"$out"
echo "written: $out"
