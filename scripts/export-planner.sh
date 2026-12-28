#!/usr/bin/env bash
# Run with a new, private directory outside the checkout as the destination.
set -euo pipefail
umask 077
dir=${1:?supply a new backup directory}
mkdir -m 700 "$dir"
mkdir "$dir/files"
k=(kubectl --context desktop-02 -n life-planner)
pg=("${k[@]}" exec -i postgres-1 -c postgres --)
"${pg[@]}" pg_dump -U postgres -d life_planner -Fc --no-owner --no-acl >"$dir/postgres.dump"
"${pg[@]}" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d life_planner \
  <"$(dirname "$0")/export-planner.sql" >"$dir/source.json"
jq -e '.activeUploads == 0 and all(.asset_processings[]?; .status == "completed" or .status == "failed")' \
  "$dir/source.json" >/dev/null

# Keep the old application's credentials in this process tree only.
envspec=$("${k[@]}" get deployment life-planner-app -o json | jq '.spec.template.spec.containers[0].env')
bucket=$(jq -er '.[] | select(.name=="S3_BUCKET") | .value' <<<"$envspec")
endpoint=$(jq -er '.[] | select(.name=="AWS_ENDPOINT_URL") | .value' <<<"$envspec")
secret=$("${k[@]}" get secret planner-assets -o json)
for key in AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION; do
  value=$(jq -er --arg key "$key" '.data[$key] | @base64d' <<<"$secret")
  export "$key=$value"
done
unset secret value AWS_SESSION_TOKEN
jq -r '.assets[]? | [.id,.object_key,.checksum] | @tsv' "$dir/source.json" >"$dir/files.tsv"
while IFS=$'\t' read -r id key checksum; do
  [[ $id =~ ^[0-9a-f-]{36}$ && $key == organizations/* && $checksum =~ ^[0-9a-f]{64}$ ]]
  aws --endpoint-url "$endpoint" s3api get-object --bucket "$bucket" --key "$key" "$dir/files/$id" >/dev/null
  [[ $(shasum -a 256 "$dir/files/$id" | cut -d' ' -f1) == "$checksum" ]]
done <"$dir/files.tsv"
touch "$dir/verified"
jq 'del(.activeUploads) | map_values(length)' "$dir/source.json"
