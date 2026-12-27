# syntax=docker/dockerfile:1
# Packages the worker Lambdas for docker-compose.e2e.yml and copies them to the volume at /out,
# where setup-aws.py picks them up. Build context is the repository root.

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
COPY apps/eval-lambda ./apps/eval-lambda
COPY apps/file-translation-chunk-lambda ./apps/file-translation-chunk-lambda
COPY apps/file-translation-finish-lambda ./apps/file-translation-finish-lambda
COPY apps/file-translation-prepare-lambda ./apps/file-translation-prepare-lambda
COPY apps/file-translation-sweeper-lambda ./apps/file-translation-sweeper-lambda
COPY apps/glossary-interchange-lambda ./apps/glossary-interchange-lambda
COPY apps/guideline-ingest-lambda ./apps/guideline-ingest-lambda
COPY apps/memory-interchange-lambda ./apps/memory-interchange-lambda
COPY apps/memory-match-lambda ./apps/memory-match-lambda
COPY apps/operations-lambda ./apps/operations-lambda
COPY apps/visual-context-match-lambda ./apps/visual-context-match-lambda
COPY docker/floci-e2e/forward ./docker/floci-e2e/forward
# Built for the host's architecture: Floci runs functions in containers of that architecture.
RUN --mount=type=cache,target=/root/.cache/go-build \
    set -eux; \
    mkdir -p /workers /build; \
    : "One go build for all of them, so shared packages are loaded once and the links run at the same time."; \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /build/ ./apps/*-lambda ./docker/floci-e2e/forward; \
    cd /build; \
    for lambda in *-lambda; do \
        worker="${lambda%-lambda}"; \
        mkdir "${worker}"; \
        mv "${lambda}" "${worker}/bootstrap"; \
    done; \
    : "These workers call the AI mock, so they start through the forwarder."; \
    for worker in eval file-translation-chunk; do \
        mv "${worker}/bootstrap" "${worker}/handler"; \
        cp forward "${worker}/bootstrap"; \
    done; \
    rm forward; \
    for worker in */; do \
        zip -j "/workers/${worker%/}.zip" "${worker}"*; \
    done

FROM alpine:3.23
RUN apk add --no-cache zip
COPY --from=workers /workers /workers
# mock-gateway makes its CA when its image is built, so the CA certificate goes into each zip here.
CMD ["sh", "-euc", "cp -R /workers/. /out/; mkdir /tmp/certs; cp /mock-gateway-ca/ca.pem /tmp/certs/; cd /tmp; for worker in /out/*.zip; do zip -q \"$worker\" certs/ca.pem; done"]
