#!/usr/bin/env bash
# Run from the home-lab repo root, with kubectl pointing at the home-lab
# cluster (kubeseal fetches the controller's certificate through it).
# Creates templates/github-token.yaml: Backstage's GitHub token, sealed.
#
# Token: github.com -> Settings -> Developer settings -> Fine-grained tokens.
#   Repository access: only wexder/home-lab
#   Permissions: Contents read/write, Pull requests read/write
#   (Metadata read-only is added by GitHub)
set -euo pipefail
read -rsp "GitHub token: " token; echo
[ -n "$token" ] || { echo "empty token" >&2; exit 1; }
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" \
  https://api.github.com/repos/wexder/home-lab)
[ "$code" = 200 ] || { echo "token does not reach wexder/home-lab (HTTP $code)" >&2; exit 1; }
printf %s "$token" \
  | kubectl create secret generic backstage-github -n backstage \
      --from-file=GITHUB_TOKEN=/dev/stdin --dry-run=client -o yaml \
  | kubeseal --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller -o yaml \
  > office-kubernetes/helm/backstage/templates/github-token.yaml
echo "written office-kubernetes/helm/backstage/templates/github-token.yaml"
