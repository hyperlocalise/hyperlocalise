# syntax=docker/dockerfile:1
# Packages the SQS worker Lambdas for docker-compose.e2e.yml and copies them to the volume at /out,
# where setup-aws.sh picks them up. Build context is the repository root.

ARG GO_IMAGE=golang:1.27.5-bookworm

FROM ${GO_IMAGE} AS workers
RUN apt-get update \
    && apt-get install -y --no-install-recommends zip \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /repo
COPY go.mod go.sum ./
COPY third_party ./third_party
RUN go mod download
COPY internal ./internal
COPY proto ./proto
COPY apps/activity-log-lambda ./apps/activity-log-lambda
COPY apps/glossary-interchange-lambda ./apps/glossary-interchange-lambda
COPY apps/guideline-ingest-lambda ./apps/guideline-ingest-lambda
COPY apps/memory-interchange-lambda ./apps/memory-interchange-lambda
COPY apps/visual-context-match-lambda ./apps/visual-context-match-lambda
# Built for the host's architecture: Floci runs functions in containers of that architecture.
RUN --mount=type=cache,target=/root/.cache/go-build \
    set -eux; \
    mkdir /workers; \
    for dir in apps/*-lambda; do \
        worker="$(basename "${dir}" -lambda)"; \
        CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "/build/${worker}/bootstrap" "./${dir}"; \
        zip -j "/workers/${worker}.zip" "/build/${worker}/bootstrap"; \
    done

FROM busybox:1.37
COPY --from=workers /workers /workers
CMD ["cp", "-R", "/workers/.", "/out/"]
