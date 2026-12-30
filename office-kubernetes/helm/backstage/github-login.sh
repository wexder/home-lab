#!/usr/bin/env bash
# Run from the home-lab repo root, with kubectl pointing at the home-lab
# cluster. Creates templates/github-login.yaml: the Secret that turns GitHub
# login on and guest access off (both, as soon as Backstage restarts with it).
#
# OAuth app: github.com -> Settings -> Developer settings -> OAuth Apps -> New
#   Homepage URL:      https://backstage.k8s.local-k8s.tech
#   Callback URL:      https://backstage.k8s.local-k8s.tech/api/auth/github/handler/frame
#
# Only GitHub users with a User entity in catalog-info.yaml get in.
# Undo: delete templates/github-login.yaml, push, restart Backstage.
set -euo pipefail
read -rp "Client ID: " id
read -rsp "Client secret: " secret; echo
[ -n "$id" ] && [ -n "$secret" ] || { echo "empty value" >&2; exit 1; }
out=office-kubernetes/helm/backstage/templates/github-login.yaml
tmp=$(mktemp -d); trap 'rm -r "$tmp"' EXIT
# Backstage reads APP_CONFIG_a_b variables as the config key a.b.
p=APP_CONFIG_auth_providers
umask 077
printf %s "$id" > "$tmp/${p}_github_production_clientId"
printf %s "$secret" > "$tmp/${p}_github_production_clientSecret"
printf %s '[{"resolver":"usernameMatchingUserEntityName"}]' > "$tmp/${p}_github_production_signIn_resolvers"
printf %s false > "$tmp/${p}_guest_dangerouslyAllowOutsideDevelopment"
printf %s '"github"' > "$tmp/APP_CONFIG_homelab_signIn"
kubectl create secret generic backstage-github-login -n backstage \
    --from-file="$tmp" --dry-run=client -o yaml \
  | kubeseal --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller -o yaml > "$tmp.sealed"
mv "$tmp.sealed" "$out"
echo "written $out"
