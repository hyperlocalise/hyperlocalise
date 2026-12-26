"""Creates the AWS resources of docker-compose.e2e.yml. Floci runs this once at every start.

It uses boto3, which the -compat image has, and makes the functions at the same time. The AWS CLI
starts Python again for each call, which took most of a minute.
"""

import json
import os
from concurrent.futures import ThreadPoolExecutor

import boto3

env = os.environ
region = env["AWS_DEFAULT_REGION"]
queue_base_url = f"http://{env['FLOCI_HOSTNAME']}:4566/000000000000"
# Floci sets the credentials of its hooks.
session = boto3.session.Session(region_name=region)
endpoint = env.get("AWS_ENDPOINT_URL", "http://localhost:4566")


def client(service):
    return session.client(service, endpoint_url=endpoint)


s3 = client("s3")
secrets = client("secretsmanager")
sqs = client("sqs")
functions = client("lambda")

s3.create_bucket(Bucket=env["E2E_BUCKET"])
s3.create_bucket(Bucket=env["E2E_OTA_BUCKET"])
# The browser sends files straight to presigned URLs.
s3.put_bucket_cors(
    Bucket=env["E2E_BUCKET"],
    CORSConfiguration={
        "CORSRules": [
            {
                "AllowedOrigins": [env["E2E_WEB_ORIGIN"]],
                "AllowedMethods": ["GET", "HEAD", "PUT"],
                "AllowedHeaders": ["*"],
                "ExposeHeaders": ["ETag"],
            }
        ]
    },
)

# Floci gives a function valid credentials only when its role exists. It does not evaluate policies
# here, so the role has none.
role_arn = client("iam").create_role(
    RoleName="e2e-worker",
    AssumeRolePolicyDocument=json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Effect": "Allow",
                    "Principal": {"Service": "lambda.amazonaws.com"},
                    "Action": "sts:AssumeRole",
                }
            ],
        }
    ),
)["Role"]["Arn"]


def create_secret(name, values):
    """Stores values the way the workers read them, and returns the ARN."""
    return secrets.create_secret(Name=name, SecretString=json.dumps(values))["ARN"]


# Both addresses of the database: through PgBouncer, and direct.
database_arn = create_secret(
    "e2e/database",
    {
        "DATABASE_URL": env["E2E_DATABASE_URL"],
        "DATABASE_POOLER_URL": env["E2E_DATABASE_POOLER_URL"],
    },
)
autumn_arn = create_secret("e2e/autumn", {"API_KEY": env["E2E_AUTUMN_API_KEY"]})
ai_gateway_arn = create_secret("e2e/ai-gateway", {"API_KEY": env["E2E_AI_GATEWAY_API_KEY"]})
blob_arn = create_secret("e2e/blob", {"TOKEN": env["E2E_BLOB_READ_WRITE_TOKEN"]})
cookie_password_arn = create_secret(
    "e2e/workos-cookie", {"PASSWORD": env["WORKOS_COOKIE_PASSWORD"]}
)
turbopuffer_arn = create_secret("e2e/turbopuffer", {"API_KEY": env["TURBOPUFFER_API_KEY"]})

# Environment of the functions.
database_env = {
    "DATABASE_URL_SECRET_ARN": database_arn,
    "DATABASE_SECRET_KEY": "DATABASE_URL",
    "DATABASE_POOLER_SECRET_KEY": "DATABASE_POOLER_URL",
}
storage_env = {
    **database_env,
    "OBJECT_STORAGE_DEFAULT_LOCATION": "s3-files",
    "OBJECT_STORAGE_S3_FILES_BUCKET": env["E2E_BUCKET"],
    "OBJECT_STORAGE_S3_FILES_REGION": region,
}
# Text recognition is AWS Textract, which only the AI mock stands in for.
visual_context_env = {
    **storage_env,
    "AWS_ENDPOINT_URL_TEXTRACT": f"http://{env['E2E_AI_MOCK_ADDRESS']}",
}
guideline_env = {
    **storage_env,
    "TURBOPUFFER_ARN": turbopuffer_arn,
    "TURBOPUFFER_KEY": "API_KEY",
    "TURBOPUFFER_REGION": env["TURBOPUFFER_REGION"],
    "TURBOPUFFER_GUIDELINES_PREFIX": env["TURBOPUFFER_GUIDELINES_PREFIX"],
}

# The file translation pipeline: prepare, chunk and finish send to each other's queues, and the
# sweeper sends again what got lost. Each MAX_RECEIVES equals its queue's, as in production.
pipeline_files_env = {
    **storage_env,
    "OBJECT_STORAGE_LOCATIONS": "s3-files",
    "OBJECT_STORAGE_S3_FILES_PROVIDER": "s3",
    "OBJECT_STORAGE_S3_FILES_USE_PATH_STYLE": "true",
    "STORED_FILES_DEFAULT_LOCATION": "s3-files",
    "FILE_STORAGE_ACCESS": "private",
    "BLOB_READ_WRITE_TOKEN_ARN": blob_arn,
    "BLOB_READ_WRITE_TOKEN_KEY": "TOKEN",
    "VERCEL_BLOB_API_URL": env["E2E_BLOB_API_URL"],
    "VERCEL_BLOB_STORE_URL": env["E2E_BLOB_STORE_URL"],
    "AUTUMN_API_KEY_ARN": autumn_arn,
    "AUTUMN_API_KEY_KEY": "API_KEY",
    "AUTUMN_API_URL": env["E2E_AUTUMN_API_URL"],
}
prepare_env = {
    **pipeline_files_env,
    "WORKOS_COOKIE_PASSWORD_ARN": cookie_password_arn,
    "WORKOS_COOKIE_PASSWORD_KEY": "PASSWORD",
    "GO_SVC_BASE_URL": env["E2E_GO_SVC_URL"],
    "FILE_TRANSLATION_CHUNK_QUEUE_URL": f"{queue_base_url}/file-translation-chunk",
    "FILE_TRANSLATION_FINISH_QUEUE_URL": f"{queue_base_url}/file-translation-finish",
    "FILE_TRANSLATION_PREPARE_MAX_RECEIVES": "2",
}
# The AI Gateway, for the functions that docker/floci-e2e/forward starts.
ai_gateway_env = {
    "AI_GATEWAY_ARN": ai_gateway_arn,
    "AI_GATEWAY_KEY": "API_KEY",
    "AI_GATEWAY_BASE_URL": "http://localhost:4010/v1",
    "E2E_FORWARD_LISTEN": "127.0.0.1:4010",
    "E2E_FORWARD_TARGET": env["E2E_AI_MOCK_ADDRESS"],
}
chunk_env = {
    **database_env,
    **ai_gateway_env,
    "FILE_TRANSLATION_FINISH_QUEUE_URL": f"{queue_base_url}/file-translation-finish",
    "FILE_TRANSLATION_CHUNK_MAX_RECEIVES": "3",
}
finish_env = {
    **pipeline_files_env,
    "ACTIVITY_LOG_QUEUE_URL": f"{queue_base_url}/activity-log",
    "FILE_TRANSLATION_PREPARE_QUEUE_URL": f"{queue_base_url}/file-translation-prepare",
    "FILE_TRANSLATION_FINISH_MAX_RECEIVES": "2",
}
# Compares two versions of an AI translation. It sends its own queue the parts of an eval.
eval_env = {
    **database_env,
    **ai_gateway_env,
    "AUTUMN_API_KEY_ARN": autumn_arn,
    "AUTUMN_API_KEY_KEY": "API_KEY",
    "AUTUMN_API_URL": env["E2E_AUTUMN_API_URL"],
    "WORKOS_COOKIE_PASSWORD_ARN": cookie_password_arn,
    "WORKOS_COOKIE_PASSWORD_KEY": "PASSWORD",
    "GO_SVC_BASE_URL": env["E2E_GO_SVC_URL"],
    "EVAL_QUEUE_URL": f"{queue_base_url}/eval",
    "EVAL_MAX_RECEIVES": "3",
}
# Slow actions, such as merging a branch.
operations_env = {
    **storage_env,
    "OBJECT_STORAGE_LOCATIONS": "s3-files",
    "OBJECT_STORAGE_S3_FILES_PROVIDER": "s3",
    "OBJECT_STORAGE_S3_FILES_USE_PATH_STYLE": "true",
    "OPERATIONS_QUEUE_URL": f"{queue_base_url}/operations",
    # It downloads glossaries and memories from a TMS, and sends their lost runs again.
    "GLOSSARY_INTERCHANGE_QUEUE_URL": f"{queue_base_url}/glossary-interchange",
    "MEMORY_INTERCHANGE_QUEUE_URL": f"{queue_base_url}/memory-interchange",
    # The web app gives it the tokens of the TMS.
    "HYPERLOCALISE_WEB_INTERNAL_URL": env["E2E_WEB_INTERNAL_URL"],
    "WORKOS_COOKIE_PASSWORD_ARN": cookie_password_arn,
    "WORKOS_COOKIE_PASSWORD_KEY": "PASSWORD",
}
sweeper_env = {
    **database_env,
    "FILE_TRANSLATION_CHUNK_QUEUE_URL": f"{queue_base_url}/file-translation-chunk",
    "FILE_TRANSLATION_FINISH_QUEUE_URL": f"{queue_base_url}/file-translation-finish",
}


def create_queue(name, attributes):
    """Creates a queue and returns its ARN."""
    url = sqs.create_queue(QueueName=name, Attributes=attributes)["QueueUrl"]
    return sqs.get_queue_attributes(QueueUrl=url, AttributeNames=["QueueArn"])["Attributes"][
        "QueueArn"
    ]


def deploy_function(name, timeout, environment, memory=512):
    """Creates a function alone, which the web app or a test invokes. The timeout is in seconds
    and the memory in MB.
    """
    with open(f"/opt/workers/{name}.zip", "rb") as code:
        functions.create_function(
            FunctionName=name,
            Runtime="provided.al2023",
            Handler="bootstrap",
            Role=role_arn,
            Code={"ZipFile": code.read()},
            Timeout=timeout,
            MemorySize=memory,
            # Each zip holds the CA of mock-gateway in certs/. Go trusts it on top of the system's own.
            Environment={"Variables": {"SSL_CERT_DIR": "/var/task/certs", **environment}},
        )
    print(f"deployed {name}", flush=True)


def deploy_worker(name, timeout, batch_size, environment, retry_after=None, tries=3, memory=512):
    """Creates a queue, a dead-letter queue and a function of the same name.

    batch_size is the messages per invocation, and retry_after the seconds before a failed message
    comes back: the timeout, unless it is given.
    """
    dead_letter_arn = create_queue(f"{name}-dlq", {})
    queue_arn = create_queue(
        name,
        {
            "VisibilityTimeout": str(retry_after or timeout),
            "RedrivePolicy": json.dumps(
                {"deadLetterTargetArn": dead_letter_arn, "maxReceiveCount": tries}
            ),
        },
    )
    deploy_function(name, timeout, environment, memory)
    functions.create_event_source_mapping(
        EventSourceArn=queue_arn,
        FunctionName=name,
        BatchSize=batch_size,
        FunctionResponseTypes=["ReportBatchItemFailures"],
    )


with ThreadPoolExecutor(max_workers=12) as pool:
    deployments = [
        # Each timeout is longer than the one in the worker's main.go.
        pool.submit(deploy_worker, "activity-log", 60, 10, database_env),
        pool.submit(deploy_worker, "glossary-interchange", 900, 1, storage_env),
        pool.submit(deploy_worker, "guideline-ingest", 300, 1, guideline_env),
        pool.submit(deploy_worker, "memory-interchange", 900, 1, storage_env),
        pool.submit(deploy_worker, "visual-context-match", 180, 1, visual_context_env),
        # Production waits 12 to 90 minutes before it tries a failed message again. A test cannot, so
        # these come back after 30 seconds: longer than any of them takes here.
        pool.submit(deploy_worker, "file-translation-prepare", 900, 1, prepare_env, 30, 2),
        pool.submit(deploy_worker, "file-translation-chunk", 120, 1, chunk_env, 30, 3),
        pool.submit(deploy_worker, "file-translation-finish", 900, 1, finish_env, 30, 2),
        # Production also invokes this one every few minutes, to find lost work. Here only a test does.
        pool.submit(deploy_worker, "eval", 300, 1, eval_env),
        # Production also invokes this one every minute, to send lost messages again. A large copy needs
        # the memory it has there.
        pool.submit(deploy_worker, "operations", 900, 1, operations_env, None, 5, 1024),
        # Production runs the sweeper every 5 minutes. Here only a test invokes it.
        pool.submit(deploy_function, "file-translation-sweeper", 120, sweeper_env),
        pool.submit(deploy_function, "memory-match", 180, database_env),
    ]
    # Raises the first error, which makes the hook and so the stack fail.
    for deployment in deployments:
        deployment.result()
