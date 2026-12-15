#!/bin/sh
# Creates the AWS resources of docker-compose.e2e.yml. Floci runs this once at every start.
#
# Each deploy_worker call at the end creates a queue, a dead-letter queue and a function of the same
# name.
set -eu

region="$AWS_DEFAULT_REGION"
max_receive_count=3

aws s3api create-bucket --bucket "$E2E_BUCKET" >/dev/null
# The browser sends files straight to presigned URLs.
aws s3api put-bucket-cors --bucket "$E2E_BUCKET" --cors-configuration '{
  "CORSRules": [{
    "AllowedOrigins": ["'"$E2E_WEB_ORIGIN"'"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"]
  }]
}'

# Floci gives a function valid credentials only when its role exists. It does not evaluate policies
# here, so the role has none.
role_arn="$(aws iam create-role --role-name e2e-worker --query Role.Arn --output text \
  --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{
      "Effect": "Allow",
      "Principal": {"Service": "lambda.amazonaws.com"},
      "Action": "sts:AssumeRole"
    }]
  }')"

# create_secret <name> <key> <value>: stores one value the way the workers read it, prints the ARN.
create_secret() {
  aws secretsmanager create-secret --name "$1" --secret-string "{\"$2\": \"$3\"}" \
    --query ARN --output text
}

database_arn="$(create_secret e2e/database DATABASE_URL "$E2E_DATABASE_URL")"
turbopuffer_arn="$(create_secret e2e/turbopuffer API_KEY "${TURBOPUFFER_API_KEY:-unset}")"

# Environment of the functions, as members of a JSON object.
database_env='"DATABASE_URL_SECRET_ARN": "'"$database_arn"'",
  "DATABASE_SECRET_KEY": "DATABASE_URL"'
storage_env="$database_env"',
  "OBJECT_STORAGE_DEFAULT_LOCATION": "s3-files",
  "OBJECT_STORAGE_S3_FILES_BUCKET": "'"$E2E_BUCKET"'",
  "OBJECT_STORAGE_S3_FILES_REGION": "'"$region"'"'
guideline_env="$storage_env"',
  "TURBOPUFFER_ARN": "'"$turbopuffer_arn"'",
  "TURBOPUFFER_KEY": "API_KEY",
  "TURBOPUFFER_REGION": "'"${TURBOPUFFER_REGION:-}"'",
  "TURBOPUFFER_GUIDELINES_PREFIX": "'"$TURBOPUFFER_GUIDELINES_PREFIX"'"'

# create_queue <name> <attributes as JSON>: prints the queue's ARN.
create_queue() {
  queue_url="$(aws sqs create-queue --queue-name "$1" --attributes "$2" \
    --query QueueUrl --output text)"
  aws sqs get-queue-attributes --queue-url "$queue_url" --attribute-names QueueArn \
    --query Attributes.QueueArn --output text
}

# deploy_worker <name> <timeout in seconds> <messages per invocation> <environment>
deploy_worker() {
  dead_letter_arn="$(create_queue "$1-dlq" '{}')"
  queue_arn="$(create_queue "$1" '{
    "VisibilityTimeout": "'"$2"'",
    "RedrivePolicy": "{\"deadLetterTargetArn\":\"'"$dead_letter_arn"'\",\"maxReceiveCount\":'"$max_receive_count"'}"
  }')"
  aws lambda create-function --function-name "$1" --runtime provided.al2023 --handler bootstrap \
    --role "$role_arn" --zip-file "fileb:///opt/workers/$1.zip" --timeout "$2" --memory-size 512 \
    --environment "{\"Variables\": {$4}}" >/dev/null
  aws lambda create-event-source-mapping --event-source-arn "$queue_arn" --function-name "$1" \
    --batch-size "$3" --function-response-types ReportBatchItemFailures >/dev/null
  echo "deployed $1"
}

# Each timeout is longer than the one in the worker's main.go.
deploy_worker activity-log 60 10 "$database_env"
deploy_worker glossary-interchange 900 1 "$storage_env"
deploy_worker guideline-ingest 300 1 "$guideline_env"
deploy_worker memory-interchange 900 1 "$storage_env"
deploy_worker visual-context-match 180 1 "$storage_env"
