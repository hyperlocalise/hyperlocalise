projectname?=hyperlocalise
version?=$(shell git describe --abbrev=0 --tags 2>/dev/null || echo dev)
golangci_lint_version?=v2.15.0
# buf runs with `go run` so its dependencies stay out of go.mod. Keep in sync with .github/workflows/proto.yml.
buf_version?=v1.76.0
buf?=go run github.com/bufbuild/buf/cmd/buf@$(buf_version)
# Git ref the breaking-change check compares against. CI passes the pull request's base commit.
proto_base?=main
gobin?=$(shell go env GOPATH)/bin
golangci_lint_bin?=$(gobin)/golangci-lint
default: help

.PHONY: help
help: ## list makefile targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-30s\033[0m %s\n", $$1, $$2}'

.PHONY: bump
bump: ## update go dependencies
	go get -u ./...
	go mod tidy

.PHONY: check-build
check-build: ## check golang build
	@go build -ldflags "-X main.version=$(version)" -o /dev/null ./apps/cli

.PHONY: check-build-go-svc
check-build-go-svc: ## check go-svc container service build
	@go build -o /dev/null ./apps/go-svc

.PHONY: build-activity-log-lambda
build-activity-log-lambda: ## build the activity-log Lambda bootstrap binary
	@mkdir -p dist/activity-log-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/activity-log-lambda/bootstrap ./apps/activity-log-lambda

.PHONY: build-glossary-interchange-lambda
build-glossary-interchange-lambda: ## build the glossary-interchange Lambda bootstrap binary
	@mkdir -p dist/glossary-interchange-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/glossary-interchange-lambda/bootstrap ./apps/glossary-interchange-lambda

.PHONY: build-memory-interchange-lambda
build-memory-interchange-lambda: ## build the memory-interchange Lambda bootstrap binary
	@mkdir -p dist/memory-interchange-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/memory-interchange-lambda/bootstrap ./apps/memory-interchange-lambda

.PHONY: build-file-translation-chunk-lambda
build-file-translation-chunk-lambda: ## build the file-translation-chunk Lambda bootstrap binary
	@mkdir -p dist/file-translation-chunk-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/file-translation-chunk-lambda/bootstrap ./apps/file-translation-chunk-lambda

.PHONY: build-file-translation-prepare-lambda
build-file-translation-prepare-lambda: ## build the file-translation-prepare Lambda bootstrap binary
	@mkdir -p dist/file-translation-prepare-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/file-translation-prepare-lambda/bootstrap ./apps/file-translation-prepare-lambda

.PHONY: build-file-translation-sweeper-lambda
build-file-translation-sweeper-lambda: ## build the file-translation-sweeper Lambda bootstrap binary
	@mkdir -p dist/file-translation-sweeper-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/file-translation-sweeper-lambda/bootstrap ./apps/file-translation-sweeper-lambda

.PHONY: build-file-translation-finish-lambda
build-file-translation-finish-lambda: ## build the file-translation-finish Lambda bootstrap binary
	@mkdir -p dist/file-translation-finish-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/file-translation-finish-lambda/bootstrap ./apps/file-translation-finish-lambda

.PHONY: build-memory-match-lambda
build-memory-match-lambda: ## build the memory-match Lambda bootstrap binary
	@mkdir -p dist/memory-match-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/memory-match-lambda/bootstrap ./apps/memory-match-lambda

.PHONY: build-qa-validate-lambda
build-qa-validate-lambda: ## build the qa-validate Lambda and stage its dictionaries (requires libhunspell-dev + pkg-config)
	bash apps/qa-validate-lambda/build/package.sh

.PHONY: check-qa-validate-lambda
check-qa-validate-lambda: ## test the qa-validate Lambda with real Hunspell (requires hunspell, libhunspell-dev + pkg-config)
	CGO_ENABLED=1 go vet -tags cgo_hunspell ./apps/qa-validate-lambda ./internal/hunspell
	CGO_ENABLED=1 go test -tags cgo_hunspell -race ./apps/qa-validate-lambda ./internal/hunspell ./internal/i18n/qavalidate

.PHONY: build-visual-context-match-lambda
build-visual-context-match-lambda: ## build the visual-context-match Lambda bootstrap binary
	@mkdir -p dist/visual-context-match-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/visual-context-match-lambda/bootstrap ./apps/visual-context-match-lambda

.PHONY: build-guideline-ingest-lambda
build-guideline-ingest-lambda: ## build the guideline-ingest Lambda bootstrap binary
	@mkdir -p dist/guideline-ingest-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/guideline-ingest-lambda/bootstrap ./apps/guideline-ingest-lambda

.PHONY: build-eval-lambda
build-eval-lambda: ## build the eval Lambda bootstrap binary
	@mkdir -p dist/eval-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/eval-lambda/bootstrap ./apps/eval-lambda

.PHONY: build-operations-lambda
build-operations-lambda: ## build the operations Lambda bootstrap binary
	@mkdir -p dist/operations-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/operations-lambda/bootstrap ./apps/operations-lambda

# go-svc's own program: it runs the generation jobs when the Lambda runtime starts it.
.PHONY: build-iris-generation-lambda
build-iris-generation-lambda: ## build the iris-generation Lambda bootstrap binary
	@mkdir -p dist/iris-generation-lambda
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/iris-generation-lambda/bootstrap ./apps/go-svc

.PHONY: check-build-public-api
check-build-public-api: ## check standalone public API service build
	@go build -o /dev/null ./apps/public-api

.PHONY: check-build-harmonia
check-build-harmonia: ## check Harmonia sync service build
	@go build -o /dev/null ./apps/harmonia

.PHONY: check-build-go-svc-cgo
check-build-go-svc-cgo: ## check go-svc build+tests with the real cgo_hunspell provider (requires libhunspell-dev + pkg-config locally; matches apps/go-svc/Dockerfile.ecs)
	CGO_ENABLED=1 go build -tags cgo_hunspell -o /dev/null ./apps/go-svc
	CGO_ENABLED=1 go vet -tags cgo_hunspell ./apps/go-svc/...
	CGO_ENABLED=1 go test -tags cgo_hunspell -race ./apps/go-svc/...

.PHONY: spellcheck-quality
spellcheck-quality: ## measure spell check on published translations, by hand (requires libhunspell-dev + pkg-config; UPDATE=1 saves the results)
	@UPDATE=$(UPDATE) bash apps/go-svc/build/spellcheck-quality.sh

.PHONY: bench-spellcheck
bench-spellcheck: ## time spell check in a page of a QA scan, for every language (requires hunspell, libhunspell-dev + pkg-config)
	@BENCH=1 bash apps/go-svc/build/spellcheck-quality.sh

.PHONY: check-qa-validate-findings
check-qa-validate-findings: ## compare the qa-validate Lambda's findings with hl validate, for every language (requires hunspell, libhunspell-dev + pkg-config)
	@COMPARE=1 bash apps/go-svc/build/spellcheck-quality.sh

.PHONY: docker-build-go-svc
docker-build-go-svc: ## build go-svc container image locally
	docker build -f apps/go-svc/Dockerfile.ecs .

.PHONY: install
install: ## install golang binary
	@go install -ldflags "-X main.version=$(version)" ./apps/cli

.PHONY: run
run: ## run the app
	@go run -ldflags "-X main.version=$(version)" ./apps/cli

.PHONY: proto
proto: ## format, lint and regenerate the protocol code (Go and TypeScript) from proto/
	$(buf) format -w
	$(buf) lint
	$(buf) generate

.PHONY: proto-check
proto-check: ## check the protobuf schemas: format, lint and breaking changes against proto_base (main)
	$(buf) format -d --exit-code
	$(buf) lint
	@if git cat-file -e '$(proto_base):buf.yaml' 2>/dev/null; then \
		echo "$(buf) breaking --against '.git#ref=$(proto_base)'"; \
		$(buf) breaking --against '.git#ref=$(proto_base)'; \
	else \
		echo "Skipping the breaking-change check: $(proto_base) has no buf.yaml yet."; \
	fi

.PHONY: bootstrap
bootstrap: ## download tool and module dependencies
	go mod download
	go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@$(golangci_lint_version)

.PHONY: test-root
test-root: clean ## run root-module tests with JSON output and coverage
	go test -cover -coverprofile=coverage.out ./...
	go tool cover -func=coverage.out | sort -rnk3

# The CLI runs under the race detector in test-cli-race; testing it here as well
# compiled and ran every CLI package twice. Coverage lives in test-root/cover:
# nothing consumes a profile from these targets, and instrumenting every package
# slows compilation.
go_workspace_test_packages = $(shell go list ./... | grep -v -E '/apps/cli(/|$$)')

.PHONY: test-workspace
test-workspace: clean ## run workspace tests outside the CLI (the CLI runs in test-cli-race)
	go test $(go_workspace_test_packages)

.PHONY: test-go-svc
.PHONY: db-refresh
db-refresh: ## reset local Postgres (drops its volume), apply migrations, seed a workspace
	./scripts/local-db-refresh.sh

test-go-svc: ## run go-svc tests against live Postgres and Valkey (DATABASE_URL + VALKEY_URL)
	@test -n "$(DATABASE_URL)" || (echo "DATABASE_URL is required for go-svc integration tests" >&2 && exit 1)
	@test -n "$(VALKEY_URL)" || (echo "VALKEY_URL is required for go-svc integration tests" >&2 && exit 1)
	GO_SVC_INTEGRATION=1 go test -race ./apps/go-svc/...

.PHONY: e2e
e2e: ## build what changed, start the e2e stack and run the browser e2e tests (E2E_ARGS="src/e2e/flows/..." runs only those files)
	./scripts/e2e.sh $(E2E_ARGS)

.PHONY: e2e-down
e2e-down: ## remove the e2e stack and its data
	./scripts/e2e.sh down

.PHONY: test-cli-race
test-cli-race: ## run CLI tests with the race detector (the run executor is heavily concurrent)
	go test -race ./apps/cli/...

.PHONY: test
test: test-workspace test-cli-race ## run workspace-wide tests


.PHONY: bench-runsvc
bench-runsvc: ## run runsvc benchmarks
	go test -run '^$$' -bench . -benchmem -benchtime=20x ./apps/cli/internal/i18n/runsvc

.PHONY: bench-lockfile
bench-lockfile: ## run lockfile save/load benchmarks
	go test -run '^$$' -bench 'Benchmark(Save|Load)' -benchmem -benchtime=10x ./apps/cli/internal/i18n/lockfile


.PHONY: profile-runsvc-mem
profile-runsvc-mem: ## heap profile from runsvc benchmarks (writes mem.prof; inspect: go tool pprof -http=:0 mem.prof)
	go test -run '^$$' -bench 'BenchmarkPlanTasksLarge' -benchmem -benchtime=5x -memprofile=mem.prof ./apps/cli/internal/i18n/runsvc
	@echo "Profile written to mem.prof — run: go tool pprof -http=:0 mem.prof"


.PHONY: bench-evalsvc
bench-evalsvc: ## run focused evalsvc benchmarks
	go test -run '^$$' -bench 'BenchmarkRunLargeBatch' -benchmem -benchtime=20x ./apps/cli/internal/i18n/evalsvc
	go test -run '^$$' -bench 'Benchmark(EvaluatorEvaluate|PlaceholderTokens|TokenF1|NormalizeText)' -benchmem -benchtime=20x ./apps/cli/internal/i18n/evalsvc/scoring


.PHONY: bench-public-api
bench-public-api: ## run focused public-api request-path benchmarks
	go test -run '^$$' -bench 'Benchmark(GroupBilingual|NormalizeSource|EffectivePermissions|ParseQuery|ParsePagination|FileActivity|SQLFilter)' -benchmem -benchtime=20x ./apps/public-api


.PHONY: bench-go-svc
bench-go-svc: ## run the go-svc benchmarks that need no Postgres or Valkey
	go test -run '^$$' -bench . -skip '^BenchmarkDatabase' -benchmem -benchtime=20x ./apps/go-svc/...


# Merges, imports and first loads take seconds and prepare new data for each run, so they run fewer times.
.PHONY: bench-database
bench-database: ## run the editor, file list, jobs list, Harmonia, public API, QA, memory match, branch, import, progress and memory list benchmarks against Postgres and Valkey (DATABASE_URL + VALKEY_URL)
	@test -n "$(DATABASE_URL)" || (echo "DATABASE_URL is required for database benchmarks" >&2 && exit 1)
	@test -n "$(VALKEY_URL)" || (echo "VALKEY_URL is required for database benchmarks" >&2 && exit 1)
	go test -run '^$$' -bench '^BenchmarkDatabase(Editor|FileLists|Harmonia|Jobs|Progress|Qa)' -benchtime=3x -count=5 -timeout=30m ./apps/go-svc
	go test -run '^$$' -bench '^BenchmarkDatabase' -benchtime=3x -count=5 -timeout=30m ./apps/public-api
	go test -run '^$$' -bench '^BenchmarkDatabase(BranchCreate|BranchMerge|FirstProgress)' -benchtime=1x -count=3 -timeout=30m ./apps/go-svc
	go test -run '^$$' -bench '^BenchmarkDatabaseMemory(EntryStats|Library)' -benchtime=20x -timeout=30m ./apps/go-svc
	go test -p 1 -run '^$$' -bench '^BenchmarkDatabase' -benchtime=1x -count=3 -timeout=30m ./apps/memory-interchange-lambda ./apps/glossary-interchange-lambda
	go test -p 1 -run '^$$' -bench '^BenchmarkDatabase' -benchtime=5x -count=3 -timeout=30m ./internal/projectmemory ./internal/filetranslation/projecttm


# Use a database you can drop: this fills it, and deleting 1,000,000 strings afterwards took over 13 minutes.
# EXTREME_STRINGS, EXTREME_FILES, EXTREME_MEMORY_ENTRIES and EXTREME_GLOSSARY_TERMS set other sizes.
.PHONY: bench-extreme
bench-extreme: ## time the app with a very large client's data: 1,000,000 strings, 100,000 files and 2,000,000 memory entries (DATABASE_URL + VALKEY_URL)
	@test -n "$(DATABASE_URL)" || (echo "DATABASE_URL is required for database benchmarks" >&2 && exit 1)
	@test -n "$(VALKEY_URL)" || (echo "VALKEY_URL is required for database benchmarks" >&2 && exit 1)
	go test -run '^$$' -bench '^BenchmarkDatabaseExtreme' -benchtime=1x -timeout=3h ./apps/go-svc
	go test -run '^$$' -bench '^BenchmarkDatabaseExtreme' -benchtime=1x -timeout=3h ./apps/public-api


.PHONY: bench-large
bench-large: bench-database ## run bench-database and the benchmarks of large files and glossaries
	go test -run '^$$' -bench '^BenchmarkFormats' -benchtime=5x -count=5 ./internal/i18n/translationfileparser
	go test -run '^$$' -bench '^BenchmarkGlossaryFindingsByGlossarySize' -count=5 -benchtime=50ms ./internal/i18n/qavalidate


.PHONY: clean
clean: ## clean up environment
	@rm -rf coverage.out test-report.jsonl dist/ $(projectname)


.PHONY: cover
cover: ## display root-module test coverage
	go test -v -race $(shell go list ./... | grep -v /vendor/) -v -coverprofile=coverage.out
	go tool cover -func=coverage.out


.PHONY: fmt
fmt: ## format go files
	go tool gofumpt -w .
	go tool gci write --skip-vendor --skip-generated .


.PHONY: lint
lint: ## lint go files
	$(golangci_lint_bin) run ./...


.PHONY: precommit
precommit: ## run local CI validation flow
	make clean
	make fmt
	git diff --exit-code
	make lint
	make test
	make check-build

.PHONY: staticcheck
staticcheck: ## run staticcheck directly
	go tool staticcheck ./...

.PHONY: bazel-build
bazel-build: ## build every Go target with Bazel
	bazel build //...

.PHONY: bazel-test
bazel-test: ## run Go unit tests with Bazel (integration tests skip without DATABASE_URL)
	bazel test //...

.PHONY: gazelle
gazelle: ## regenerate BUILD.bazel files and MODULE.bazel repos after Go package or import changes
	bazel run //:gazelle
	bazel mod tidy
