# syntax=docker/dockerfile:1
# check=skip=InvalidDefaultArgInFrom
# Base image for the Go builds of docker-compose.e2e.yml: the Go toolchain with the modules,
# Orchestrion and the Hunspell dictionaries already downloaded. Production images do not use it.
# Build it with scripts/e2e-base-images.sh, which passes the Go version of apps/go-svc/Dockerfile.ecs.
# Build context: the repository root.
#
# No default on purpose: a second copy of the version could fall behind. That is the check skipped above.
ARG GO_IMAGE

FROM ${GO_IMAGE} AS dictionaries
COPY internal/i18n/spellcheck/DICTIONARIES.md /repo/internal/i18n/spellcheck/DICTIONARIES.md
COPY apps/go-svc/build/fetch-dictionaries.sh /repo/apps/go-svc/build/fetch-dictionaries.sh
RUN bash /repo/apps/go-svc/build/fetch-dictionaries.sh /repo /dictionaries-staging/hunspell /dictionaries-staging/licenses \
    && chmod 0644 /dictionaries-staging/hunspell/*.aff /dictionaries-staging/hunspell/*.dic

# The same module and Orchestrion steps as apps/go-svc/Dockerfile.ecs, so they find their work done.
FROM ${GO_IMAGE} AS modules
WORKDIR /repo
COPY go.mod go.sum orchestrion.tool.go ./
COPY third_party ./third_party
RUN go mod download
RUN go install "github.com/DataDog/orchestrion@$(go list -m -f '{{.Version}}' github.com/DataDog/orchestrion)"

FROM ${GO_IMAGE}
COPY --from=modules /go /go
# Lets `go install` of Orchestrion finish without compiling it again.
COPY --from=modules /root/.cache/go-build /root/.cache/go-build
# docker-compose.e2e-base.yml uses this image in place of the dictionaries stage of Dockerfile.ecs.
COPY --from=dictionaries /dictionaries-staging /dictionaries-staging
