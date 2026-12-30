# syntax=docker/dockerfile:1
# The private billing service, for the e2e stack. Its source is the build context "billing", a checkout
# that E2E_BILLING_REPO names. Nothing of it is kept here. docker-compose.e2e-billing.yml builds this.
ARG GO_IMAGE=golang:1.27.5-bookworm

FROM ${GO_IMAGE} AS builder
WORKDIR /repo
COPY --from=billing go.mod go.sum ./
RUN go mod download
COPY --from=billing internal ./internal
COPY --from=billing billing-svc ./billing-svc
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /service ./billing-svc

FROM gcr.io/distroless/static-debian12:nonroot
COPY --link --from=builder /service /service
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/service"]
