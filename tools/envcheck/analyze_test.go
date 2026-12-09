package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"sort"
	"testing"
)

func analyzeSource(t *testing.T, src string) []Finding {
	t.Helper()
	fset := token.NewFileSet()
	f, err := parser.ParseFile(fset, "main.go", "package main\n"+src, 0)
	if err != nil {
		t.Fatal(err)
	}
	a := &analyzer{fset: fset, root: ".", consts: collectConsts([]*ast.File{f}), funcs: map[string]*ast.FuncDecl{}, warned: map[string]bool{}}
	for _, decl := range f.Decls {
		if fn, ok := decl.(*ast.FuncDecl); ok && fn.Recv == nil && fn.Body != nil {
			a.funcs[fn.Name.Name] = fn
		}
	}
	for _, decl := range f.Decls {
		fn, ok := decl.(*ast.FuncDecl)
		if !ok || fn.Body == nil {
			continue
		}
		a.holders = map[string]string{}
		a.okVars = map[string]string{}
		a.passCollect("main.go", fn.Body)
		a.passFallback("main.go", fn.Body)
	}
	return a.findings
}

func verdict(findings []Finding) map[string]string {
	out := map[string]string{}
	for _, f := range findings {
		if _, ok := out[f.Env]; ok {
			continue
		}
		if f.Fallback == nil {
			out[f.Env] = "required"
		} else {
			out[f.Env] = "fallback:" + f.Fallback.Kind
		}
	}
	return out
}

func TestDefaultAssignmentIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func f() string {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	return port
}`))
	if v["PORT"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestConstDefaultIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
const defaultPort = "8080"
func f() string {
	port := os.Getenv("PORT")
	if port == "" {
		port = defaultPort
	}
	return port
}`))
	if v["PORT"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestReturnDefaultIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"os"
	"strings"
)
func baseURL() string {
	host := strings.TrimSpace(os.Getenv("WORKOS_API_HOSTNAME"))
	if host == "" {
		return "https://api.workos.com"
	}
	return "https://" + host
}`))
	if v["WORKOS_API_HOSTNAME"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestGatedSetupIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"os"
	"strings"
)
func f() bool {
	if key := strings.TrimSpace(os.Getenv("WORKOS_API_KEY")); key != "" {
		setup(key)
		return true
	}
	return false
}
func setup(string) {}`))
	if v["WORKOS_API_KEY"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestGuardErrorIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"errors"
	"os"
)
func f() error {
	if os.Getenv("DATABASE_URL") == "" {
		return errors.New("DATABASE_URL is required")
	}
	return nil
}`))
	if v["DATABASE_URL"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestHelperWrappedIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func irisFirstNonEmpty(v ...string) string { return "" }
var _ = irisFirstNonEmpty
func f() string {
	return irisFirstNonEmpty(os.Getenv("IRIS_VISION_MODEL"), "gateway", "default")
}`))
	if v["IRIS_VISION_MODEL"] != "fallback:helper" {
		t.Fatalf("got %v", v)
	}
}

func TestSingleArgHelperIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func irisFirstNonEmpty(v ...string) string { return "" }
var _ = irisFirstNonEmpty
func f() string {
	return irisFirstNonEmpty(os.Getenv("LONELY"))
}`))
	if v["LONELY"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestChainedEnvIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"os"
	"strings"
)
func f() string {
	model := strings.TrimSpace(os.Getenv("GUIDELINE_CHECK_REASONING_MODEL"))
	if model == "" {
		model = strings.TrimSpace(os.Getenv("GUIDELINE_CHECK_MODEL"))
	}
	if model == "" {
		model = "default"
	}
	return model
}`))
	if v["GUIDELINE_CHECK_REASONING_MODEL"] != "fallback:chain" {
		t.Fatalf("got %v", v)
	}
	if v["GUIDELINE_CHECK_MODEL"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestDerivedCallIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"os"
	"strings"
)
func fromEndpoint() string { return "" }
var _ = fromEndpoint
func f() string {
	url := strings.TrimSpace(os.Getenv("VALKEY_URL"))
	if url == "" {
		url = fromEndpoint()
	}
	return url
}`))
	if v["VALKEY_URL"] != "fallback:derived" {
		t.Fatalf("got %v", v)
	}
}

func TestNoCheckIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func f() string {
	return os.Getenv("HYPERLOCALISE_PUBLIC_APP_URL")
}`))
	if v["HYPERLOCALISE_PUBLIC_APP_URL"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestConstIndirection(t *testing.T) {
	fset := token.NewFileSet()
	f, err := parser.ParseFile(fset, "main.go", `package main
import "os"
const queueURLEnv = "QUEUE_URL"
func f() string { return os.Getenv(queueURLEnv) }
`, 0)
	if err != nil {
		t.Fatal(err)
	}
	a := &analyzer{fset: fset, root: ".", consts: collectConsts([]*ast.File{f}), warned: map[string]bool{}}
	for _, decl := range f.Decls {
		fn, ok := decl.(*ast.FuncDecl)
		if !ok || fn.Body == nil {
			continue
		}
		a.holders = map[string]string{}
		a.okVars = map[string]string{}
		a.passCollect("main.go", fn.Body)
		a.passFallback("main.go", fn.Body)
	}
	v := verdict(a.findings)
	if v["QUEUE_URL"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestChainedReassignmentUpdatesHolder(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"os"
	"strings"
)
func f() string {
	model := strings.TrimSpace(os.Getenv("REASONING_MODEL"))
	if model == "" {
		model = strings.TrimSpace(os.Getenv("BASE_MODEL"))
	}
	if model == "" {
		model = "default"
	}
	return model
}`))
	if v["REASONING_MODEL"] != "fallback:chain" {
		t.Fatalf("got %v", v)
	}
	if v["BASE_MODEL"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestNonEmptyEarlyReturnIsChain(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"os"
	"strings"
)
func baseURL() string {
	if value := strings.TrimSpace(os.Getenv("WEB_INTERNAL_URL")); value != "" {
		return value
	}
	return strings.TrimSpace(os.Getenv("PUBLIC_APP_URL"))
}`))
	if v["WEB_INTERNAL_URL"] != "fallback:chain" {
		t.Fatalf("got %v", v)
	}
	if v["PUBLIC_APP_URL"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestNonEmptyEarlyReturnWithoutDefaultIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"errors"
	"os"
)
func f() (string, error) {
	if key := os.Getenv("API_KEY"); key != "" {
		return key, nil
	}
	return "", errors.New("API_KEY is required")
}`))
	if v["API_KEY"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestLookupEnvDefaultIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func f() string {
	v, ok := os.LookupEnv("CACHE_TTL")
	if !ok {
		v = "300"
	}
	return v
}`))
	if v["CACHE_TTL"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestCalleeDefaultIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"context"
	"os"
)
const publicConsumerMaxDBConns = 4
func publicConsumerConnLimit(override string) (int32, error) {
	if override == "" {
		return publicConsumerMaxDBConns, nil
	}
	return 4, nil
}
func openDB(ctx context.Context, url string) (int, error) {
	return openCapped(ctx, url, os.Getenv("PUBLIC_CONSUMER_MAX_DB_CONNS"))
}
func openCapped(ctx context.Context, url string, override string) (int, error) {
	return openPublic(ctx, url, override)
}
func openPublic(ctx context.Context, url string, override string) (int, error) {
	limit, err := publicConsumerConnLimit(override)
	if err != nil {
		return 0, err
	}
	return int(limit), nil
}
var _ = context.Background`))
	if v["PUBLIC_CONSUMER_MAX_DB_CONNS"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestReturnErrorIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"errors"
	"os"
)
func f() error {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		return errors.New("DATABASE_URL is required")
	}
	return nil
}`))
	if v["DATABASE_URL"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestMultiValueReturnDefaultIsFallback(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func f() (int, error) {
	v := os.Getenv("LIMIT")
	if v == "" {
		return 8, nil
	}
	return 1, nil
}`))
	if v["LIMIT"] != "fallback:default" {
		t.Fatalf("got %v", v)
	}
}

func TestReturnHolderIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import "os"
func f() (string, error) {
	v := os.Getenv("TOKEN")
	if v == "" {
		return v, nil
	}
	return v, nil
}`))
	if v["TOKEN"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestLookupEnvErrorIsRequired(t *testing.T) {
	v := verdict(analyzeSource(t, `
import (
	"errors"
	"os"
)
func f() (string, error) {
	v, ok := os.LookupEnv("DATABASE_URL")
	if !ok {
		return "", errors.New("DATABASE_URL is required")
	}
	return v, nil
}`))
	if v["DATABASE_URL"] != "required" {
		t.Fatalf("got %v", v)
	}
}

func TestSortedRequiredOutput(t *testing.T) {
	in := map[string]string{"B": "required", "A": "required"}
	var got []string
	for e, k := range in {
		if k == "required" {
			got = append(got, e)
		}
	}
	sort.Strings(got)
	if len(got) != 2 || got[0] != "A" || got[1] != "B" {
		t.Fatalf("got %v", got)
	}
}
