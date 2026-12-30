#!/usr/bin/env bash
# Run from the home-lab repo root, with kubectl pointing at the home-lab
# cluster and the OpenStack admin login in ~/.config/openstack-lab/clouds.yaml.
# Gives the read-only OpenStack user "portal" (datacenter-lab, tofu/portal) a
# new random password and seals it into templates/openstack-login.yaml.
set -euo pipefail
export OS_CLIENT_CONFIG_FILE=~/.config/openstack-lab/clouds.yaml
cloud=kolla-admin
out=office-kubernetes/helm/backstage/templates/openstack-login.yaml
tmp=$(mktemp -d); trap 'rm -r "$tmp"' EXIT
umask 077
auth_url=$(openstack --os-cloud "$cloud" configuration show -f value -c auth.auth_url)
printf %s "$auth_url" > "$tmp/OPENSTACK_AUTH_URL"
printf %s portal > "$tmp/OPENSTACK_USERNAME"
openssl rand -hex 32 | tr -d '\n' > "$tmp/OPENSTACK_PASSWORD"
# Seal first: a failure here must not leave Backstage with an old password.
kubectl create secret generic backstage-openstack -n backstage \
    --from-file="$tmp" --dry-run=client -o yaml \
  | kubeseal --controller-namespace sealed-secrets \
      --controller-name sealed-secrets-controller -o yaml > "$tmp.sealed"
openstack --os-cloud "$cloud" user set --password "$(cat "$tmp/OPENSTACK_PASSWORD")" portal
mv "$tmp.sealed" "$out"
echo "written $out"
