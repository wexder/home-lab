#!/usr/bin/env bash
# Run from the home-lab repo root, with kubectl pointing at the home-lab
# cluster (kubeseal fetches the controller's certificate through it).
# Creates templates/argocd-token.yaml: the Backstage ArgoCD token, sealed.
# Uses ArgoCD's REST API through the gateway (the CLI's gRPC-web gets 404 there,
# and kubectl port-forward drops on the first reset connection).
set -euo pipefail
API=https://argocd.k8s.local-k8s.tech/api/v1
read -rsp "ArgoCD admin password: " pw; echo
session=$(jq -n --arg p "$pw" '{username:"admin",password:$p}' \
  | curl -skf -X POST -H 'Content-Type: application/json' --data @- "$API/session" | jq -r .token)
unset pw
[ -n "$session" ] && [ "$session" != null ] || { echo "login failed" >&2; exit 1; }
token=$(curl -skf -X POST -H "Authorization: Bearer $session" -H 'Content-Type: application/json' \
  -d '{}' "$API/account/backstage/token" | jq -r .token)
[ -n "$token" ] && [ "$token" != null ] || { echo "no token (is accounts.backstage: apiKey synced?)" >&2; exit 1; }
printf %s "$token" \
  | kubectl create secret generic backstage-argocd -n backstage \
      --from-file=ARGOCD_AUTH_TOKEN=/dev/stdin --dry-run=client -o yaml \
  | kubeseal --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller -o yaml \
  > office-kubernetes/helm/backstage/templates/argocd-token.yaml
echo "written office-kubernetes/helm/backstage/templates/argocd-token.yaml"
