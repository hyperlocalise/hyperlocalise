#!/usr/bin/env python3
"""Creates the AWS resources of docker-compose.e2e.yml. Floci runs this once at every start.

Each worker listed in main() gets a queue, a dead-letter queue and a function of the same name.
"""

import io
import json
import os
import zipfile

import boto3

REGION = os.environ["AWS_DEFAULT_REGION"]
BUCKET = os.environ["E2E_BUCKET"]
WEB_ORIGIN = os.environ["E2E_WEB_ORIGIN"]
MAX_RECEIVE_COUNT = 3

STORAGE_ENV = {
    "OBJECT_STORAGE_DEFAULT_LOCATION": "s3-files",
    "OBJECT_STORAGE_S3_FILES_BUCKET": BUCKET,
    "OBJECT_STORAGE_S3_FILES_REGION": REGION,
}


def create_secret(client, name, key, value):
    """Stores one value the way the workers read it, and returns the secret's ARN."""
    return client.create_secret(Name=name, SecretString=json.dumps({key: value}))["ARN"]


def create_bucket(client):
    client.create_bucket(Bucket=BUCKET)
    # The browser sends files straight to presigned URLs.
    client.put_bucket_cors(
        Bucket=BUCKET,
        CORSConfiguration={
            "CORSRules": [
                {
                    "AllowedOrigins": [WEB_ORIGIN],
                    "AllowedMethods": ["GET", "HEAD", "PUT"],
                    "AllowedHeaders": ["*"],
                    "ExposeHeaders": ["ETag"],
                }
            ]
        },
    )


def create_queue(client, name, visibility_timeout):
    """Creates a queue with a dead-letter queue, and returns the queue's ARN."""

    def create(queue_name, attributes):
        url = client.create_queue(QueueName=queue_name, Attributes=attributes)["QueueUrl"]
        return client.get_queue_attributes(QueueUrl=url, AttributeNames=["QueueArn"])["Attributes"][
            "QueueArn"
        ]

    dead_letter_arn = create(f"{name}-dlq", {})
    return create(
        name,
        {
            "VisibilityTimeout": str(visibility_timeout),
            "RedrivePolicy": json.dumps(
                {"deadLetterTargetArn": dead_letter_arn, "maxReceiveCount": MAX_RECEIVE_COUNT}
            ),
        },
    )


def create_worker_role(client):
    """Creates the role the functions run as, and returns its ARN.

    Floci gives a function valid credentials only when its role exists. It does not evaluate
    policies here, so the role has none.
    """
    trust_policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": "lambda.amazonaws.com"},
                "Action": "sts:AssumeRole",
            }
        ],
    }
    role = client.create_role(
        RoleName="e2e-worker", AssumeRolePolicyDocument=json.dumps(trust_policy)
    )
    return role["Role"]["Arn"]


def zip_worker(name):
    with open(f"/opt/workers/{name}/bootstrap", "rb") as binary:
        content = binary.read()
    entry = zipfile.ZipInfo("bootstrap")
    entry.external_attr = 0o755 << 16
    entry.compress_type = zipfile.ZIP_DEFLATED
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as bundle:
        bundle.writestr(entry, content)
    return archive.getvalue()


def main():
    s3, sqs, secrets, functions, iam = (
        boto3.client(service) for service in ("s3", "sqs", "secretsmanager", "lambda", "iam")
    )
    create_bucket(s3)
    role_arn = create_worker_role(iam)

    database_env = {
        "DATABASE_URL_SECRET_ARN": create_secret(
            secrets, "e2e/database", "DATABASE_URL", os.environ["E2E_DATABASE_URL"]
        ),
        "DATABASE_SECRET_KEY": "DATABASE_URL",
    }
    turbopuffer_env = {
        "TURBOPUFFER_ARN": create_secret(
            secrets, "e2e/turbopuffer", "API_KEY", os.environ["TURBOPUFFER_API_KEY"] or "unset"
        ),
        "TURBOPUFFER_KEY": "API_KEY",
        "TURBOPUFFER_REGION": os.environ["TURBOPUFFER_REGION"],
        "TURBOPUFFER_GUIDELINES_PREFIX": os.environ["TURBOPUFFER_GUIDELINES_PREFIX"],
    }

    # name: (timeout in seconds, messages per invocation, extra environment).
    # Each timeout is longer than the one in the worker's main.go.
    workers = {
        "activity-log": (60, 10, {}),
        "glossary-interchange": (900, 1, STORAGE_ENV),
        "guideline-ingest": (300, 1, STORAGE_ENV | turbopuffer_env),
        "memory-interchange": (900, 1, STORAGE_ENV),
        "visual-context-match": (180, 1, STORAGE_ENV),
    }
    for name, (timeout, batch_size, extra_env) in workers.items():
        queue_arn = create_queue(sqs, name, visibility_timeout=timeout)
        functions.create_function(
            FunctionName=name,
            Runtime="provided.al2023",
            Handler="bootstrap",
            Role=role_arn,
            Code={"ZipFile": zip_worker(name)},
            Timeout=timeout,
            MemorySize=512,
            Environment={"Variables": database_env | extra_env},
        )
        functions.create_event_source_mapping(
            EventSourceArn=queue_arn,
            FunctionName=name,
            BatchSize=batch_size,
            FunctionResponseTypes=["ReportBatchItemFailures"],
        )
        print(f"deployed {name}")


if __name__ == "__main__":
    main()
