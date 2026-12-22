# syntax=docker/dockerfile:1
# Build from the repository root: docker build -f apps/harmonia/Dockerfile .
# Compiled with Datadog Orchestrion (the version go.mod pins, same as
# apps/go-svc) so net/http, pgx, and slog are auto-instrumented for APM.
#
# Layers are ordered so a source-only change reuses the module download and
# Orchestrion layers, and only `go build` runs again.
ARG GO_IMAGE=golang:1.27.5-bookworm

FROM ${GO_IMAGE} AS builder
WORKDIR /repo

# Module inputs only. third_party is here because go.mod replaces
# crowdin-api-client-go with ./third_party/crowdin-api-client-go.
COPY go.mod go.sum orchestrion.tool.go ./
COPY third_party ./third_party
RUN go mod download
# Install the Orchestrion version go.mod pins, so the tool always matches its
# dd-trace-go integrations. It goes through @version because go.sum (without
# go.work) does not carry hashes for Orchestrion's own dependencies.
RUN go install "github.com/DataDog/orchestrion@$(go list -m -f '{{.Version}}' github.com/DataDog/orchestrion)"

# Copy all of internal/ so new shared packages compile without Dockerfile edits.
COPY internal ./internal
# Generated Harmonia sync types.
COPY proto ./proto
COPY apps/harmonia ./apps/harmonia

# The build cache mount makes rebuilds incremental where the builder keeps
# cache mounts (local Docker, a persistent CI builder).
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 orchestrion go build -trimpath -ldflags="-s -w" -o /harmonia ./apps/harmonia

FROM gcr.io/distroless/static-debian12:nonroot
COPY --link --from=builder /harmonia /harmonia
ENV PORT=8082
EXPOSE 8082
USER nonroot:nonroot
ENTRYPOINT ["/harmonia"]
