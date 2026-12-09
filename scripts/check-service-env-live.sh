#!/usr/bin/env bash
# Diff live ECS task-definition env against scripts/service-env-contract.json.
# Requires: aws cli, jq, an SSO login first:
#   aws sso login --profile HL
set -euo pipefail

PROFILE="${AWS_PROFILE:-HL}"
REGION="${AWS_REGION:-us-east-1}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for svc in go-svc public-api; do
  param="/hyperlocalise/prod/ecs/$svc/task_definition_arn"
  echo "== $svc ($param) =="
  td=$(AWS_PROFILE="$PROFILE" aws ssm get-parameter \
    --name "$param" --region "$REGION" \
    --query 'Parameter.Value' --output text)
  echo "task definition: $td"
  AWS_PROFILE="$PROFILE" aws ecs describe-task-definition \
    --task-definition "$td" --region "$REGION" \
    --query "taskDefinition.containerDefinitions[?name==\`$svc\`].[environment,secrets]" \
    --output json |
    jq -r '.[0][0][].name, .[0][1][].name' | sort -u | tee "/tmp/live-$svc-env.txt"
  echo "--- missing from live task definition (in contract, not live) ---"
  node -e "
    const c = require('$ROOT/scripts/service-env-contract.json')['$svc'];
    const want = new Set([...c.secrets, ...c.plain]);
    const live = new Set(require('fs').readFileSync('/tmp/live-$svc-env.txt','utf8').split('\n').map(s=>s.trim()).filter(Boolean));
    for (const e of [...want].sort()) if (!live.has(e)) console.log(e);
  "
  echo "--- extra in live task definition (live, not in contract) ---"
  node -e "
    const c = require('$ROOT/scripts/service-env-contract.json')['$svc'];
    const want = new Set([...c.secrets, ...c.plain]);
    const live = require('fs').readFileSync('/tmp/live-$svc-env.txt','utf8').split('\n').map(s=>s.trim()).filter(Boolean);
    for (const e of live.sort()) if (!want.has(e)) console.log(e);
  "
done
