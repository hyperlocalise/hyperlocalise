#!/bin/sh
# Creates the AWS resources of docker-compose.e2e.yml. Floci runs this once at every start.
#
# Each deploy_worker call at the end creates a queue, a dead-letter queue and a function of the same
# name. deploy_function creates a function alone, which the web app or a test invokes.
set -eu

region="$AWS_DEFAULT_REGION"
queue_base_url="http://$FLOCI_HOSTNAME:4566/000000000000"

aws s3api create-bucket --bucket "$E2E_BUCKET" >/dev/null
aws s3api create-bucket --bucket "$E2E_OTA_BUCKET" >/dev/null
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

# Both addresses of the database: through PgBouncer, and direct.
database_arn="$(aws secretsmanager create-secret --name e2e/database \
  --secret-string '{"DATABASE_URL": "'"$E2E_DATABASE_URL"'", "DATABASE_POOLER_URL": "'"$E2E_DATABASE_POOLER_URL"'"}' \
  --query ARN --output text)"
autumn_arn="$(create_secret e2e/autumn API_KEY "$E2E_AUTUMN_API_KEY")"
ai_gateway_arn="$(create_secret e2e/ai-gateway API_KEY "$E2E_AI_GATEWAY_API_KEY")"
blob_arn="$(create_secret e2e/blob TOKEN "$E2E_BLOB_READ_WRITE_TOKEN")"
cookie_password_arn="$(create_secret e2e/workos-cookie PASSWORD "$WORKOS_COOKIE_PASSWORD")"
turbopuffer_arn="$(create_secret e2e/turbopuffer API_KEY "$TURBOPUFFER_API_KEY")"

# Environment of the functions, as members of a JSON object.
database_env='"DATABASE_URL_SECRET_ARN": "'"$database_arn"'",
  "DATABASE_SECRET_KEY": "DATABASE_URL",
  "DATABASE_POOLER_SECRET_KEY": "DATABASE_POOLER_URL"'
storage_env="$database_env"',
  "OBJECT_STORAGE_DEFAULT_LOCATION": "s3-files",
  "OBJECT_STORAGE_S3_FILES_BUCKET": "'"$E2E_BUCKET"'",
  "OBJECT_STORAGE_S3_FILES_REGION": "'"$region"'"'
# Text recognition is AWS Textract, which only the AI mock stands in for.
visual_context_env="$storage_env"',
  "AWS_ENDPOINT_URL_TEXTRACT": "http://'"$E2E_AI_MOCK_ADDRESS"'"'
guideline_env="$storage_env"',
  "TURBOPUFFER_ARN": "'"$turbopuffer_arn"'",
  "TURBOPUFFER_KEY": "API_KEY",
  "TURBOPUFFER_REGION": "'"$TURBOPUFFER_REGION"'",
  "TURBOPUFFER_GUIDELINES_PREFIX": "'"$TURBOPUFFER_GUIDELINES_PREFIX"'"'

# The file translation pipeline: prepare, chunk and finish send to each other's queues, and the
# sweeper sends again what got lost. Each MAX_RECEIVES equals its queue's, as in production.
pipeline_files_env="$storage_env"',
  "OBJECT_STORAGE_LOCATIONS": "s3-files",
  "OBJECT_STORAGE_S3_FILES_PROVIDER": "s3",
  "OBJECT_STORAGE_S3_FILES_USE_PATH_STYLE": "true",
  "STORED_FILES_DEFAULT_LOCATION": "s3-files",
  "FILE_STORAGE_ACCESS": "private",
  "BLOB_READ_WRITE_TOKEN_ARN": "'"$blob_arn"'",
  "BLOB_READ_WRITE_TOKEN_KEY": "TOKEN",
  "VERCEL_BLOB_API_URL": "'"$E2E_BLOB_API_URL"'",
  "VERCEL_BLOB_STORE_URL": "'"$E2E_BLOB_STORE_URL"'",
  "AUTUMN_API_KEY_ARN": "'"$autumn_arn"'",
  "AUTUMN_API_KEY_KEY": "API_KEY",
  "AUTUMN_API_URL": "'"$E2E_AUTUMN_API_URL"'"'
prepare_env="$pipeline_files_env"',
  "WORKOS_COOKIE_PASSWORD_ARN": "'"$cookie_password_arn"'",
  "WORKOS_COOKIE_PASSWORD_KEY": "PASSWORD",
  "GO_SVC_BASE_URL": "'"$E2E_GO_SVC_URL"'",
  "FILE_TRANSLATION_CHUNK_QUEUE_URL": "'"$queue_base_url"'/file-translation-chunk",
  "FILE_TRANSLATION_FINISH_QUEUE_URL": "'"$queue_base_url"'/file-translation-finish",
  "FILE_TRANSLATION_PREPARE_MAX_RECEIVES": "2"'
chunk_env="$database_env"',
  "AI_GATEWAY_ARN": "'"$ai_gateway_arn"'",
  "AI_GATEWAY_KEY": "API_KEY",
  "AI_GATEWAY_BASE_URL": "http://localhost:4010/v1",
  "E2E_FORWARD_LISTEN": "127.0.0.1:4010",
  "E2E_FORWARD_TARGET": "'"$E2E_AI_MOCK_ADDRESS"'",
  "FILE_TRANSLATION_FINISH_QUEUE_URL": "'"$queue_base_url"'/file-translation-finish",
  "FILE_TRANSLATION_CHUNK_MAX_RECEIVES": "3"'
finish_env="$pipeline_files_env"',
  "ACTIVITY_LOG_QUEUE_URL": "'"$queue_base_url"'/activity-log",
  "FILE_TRANSLATION_PREPARE_QUEUE_URL": "'"$queue_base_url"'/file-translation-prepare",
  "FILE_TRANSLATION_FINISH_MAX_RECEIVES": "2"'
sweeper_env="$database_env"',
  "FILE_TRANSLATION_CHUNK_QUEUE_URL": "'"$queue_base_url"'/file-translation-chunk",
  "FILE_TRANSLATION_FINISH_QUEUE_URL": "'"$queue_base_url"'/file-translation-finish"'

# create_queue <name> <attributes as JSON>: prints the queue's ARN.
create_queue() {
  queue_url="$(aws sqs create-queue --queue-name "$1" --attributes "$2" \
    --query QueueUrl --output text)"
  aws sqs get-queue-attributes --queue-url "$queue_url" --attribute-names QueueArn \
    --query Attributes.QueueArn --output text
}

# deploy_function <name> <timeout in seconds> <environment>
# Each zip holds the CA of mock-gateway in certs/. Go trusts it on top of the system's own CAs.
deploy_function() {
  aws lambda create-function --function-name "$1" --runtime provided.al2023 --handler bootstrap \
    --role "$role_arn" --zip-file "fileb:///opt/workers/$1.zip" --timeout "$2" --memory-size 512 \
    --environment "{\"Variables\": {\"SSL_CERT_DIR\": \"/var/task/certs\", $3}}" >/dev/null
  echo "deployed $1"
}

# deploy_worker <name> <timeout in seconds> <messages per invocation> <environment>
#   [seconds before a failed message comes back, default the timeout] [tries, default 3]
deploy_worker() {
  dead_letter_arn="$(create_queue "$1-dlq" '{}')"
  queue_arn="$(create_queue "$1" '{
    "VisibilityTimeout": "'"${5:-$2}"'",
    "RedrivePolicy": "{\"deadLetterTargetArn\":\"'"$dead_letter_arn"'\",\"maxReceiveCount\":'"${6:-3}"'}"
  }')"
  deploy_function "$1" "$2" "$4"
  aws lambda create-event-source-mapping --event-source-arn "$queue_arn" --function-name "$1" \
    --batch-size "$3" --function-response-types ReportBatchItemFailures >/dev/null
}

# Each timeout is longer than the one in the worker's main.go.
deploy_worker activity-log 60 10 "$database_env"
deploy_worker glossary-interchange 900 1 "$storage_env"
deploy_worker guideline-ingest 300 1 "$guideline_env"
deploy_worker memory-interchange 900 1 "$storage_env"
deploy_worker visual-context-match 180 1 "$visual_context_env"

# Production waits 12 to 90 minutes before it tries a failed message again. A test cannot, so these
# come back after 30 seconds: longer than any of them takes here.
deploy_worker file-translation-prepare 900 1 "$prepare_env" 30 2
deploy_worker file-translation-chunk 120 1 "$chunk_env" 30 3
deploy_worker file-translation-finish 900 1 "$finish_env" 30 2
# Production runs the sweeper every 5 minutes. Here only a test invokes it.
deploy_function file-translation-sweeper 120 "$sweeper_env"
deploy_function memory-match 180 "$database_env"
