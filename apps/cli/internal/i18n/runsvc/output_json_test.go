package runsvc

import (
	"os"
	"strings"
	"testing"
)

func TestMarshalJSONTargetWithFallback(t *testing.T) {
	svc := newTestService()
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case "/tmp/target.json":
			return []byte("{"), nil // malformed target template
		case "/tmp/source.json":
			return []byte(`{"hello":"Hello"}`), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalJSONTargetWithFallback("/tmp/target.json", "/tmp/source.json", map[string]string{"hello": "Bonjour"}, nil)
	if err != nil {
		t.Fatalf("marshal with fallback: %v", err)
	}
	if !strings.Contains(string(content), `"hello": "Bonjour"`) {
		t.Fatalf("expected translated value in fallback content: %s", content)
	}
}

func TestMarshalJSONTargetWithFallbackLottieUsesSourceTemplate(t *testing.T) {
	source := `{"v":"5.7.4","fr":30,"ip":0,"op":60,"layers":[{"ty":5,"nm":"Title","t":{"d":{"k":[{"s":{"t":"Hello","s":36},"t":0}]}},"ks":{"o":{"k":80}}}]}`
	staleTarget := `{"v":"5.7.4","fr":30,"ip":0,"op":60,"layers":[{"ty":5,"nm":"Title","t":{"d":{"k":[{"s":{"t":"Bonjour","s":36},"t":0}]}},"ks":{"o":{"k":100}}}]}`
	svc := newTestService()
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case "/tmp/fr/intro.json":
			return []byte(staleTarget), nil
		case "/tmp/en/intro.json":
			return []byte(source), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	content, err := svc.marshalJSONTargetWithFallback("/tmp/fr/intro.json", "/tmp/en/intro.json", map[string]string{"layers[0].t.d.k[0].s.t": "Salut"}, nil)
	if err != nil {
		t.Fatalf("marshal lottie target: %v", err)
	}
	want := strings.Replace(source, `"t":"Hello"`, `"t":"Salut"`, 1)
	if string(content) != want {
		t.Fatalf("lottie target mismatch:\n got %s\nwant %s", content, want)
	}
}

func TestMarshalJSONTargetWithFallbackJoinError(t *testing.T) {
	svc := newTestService()
	svc.readFile = func(path string) ([]byte, error) {
		switch path {
		case "/tmp/target.json", "/tmp/source.json":
			return []byte("{"), nil
		default:
			return nil, os.ErrNotExist
		}
	}

	_, err := svc.marshalJSONTargetWithFallback("/tmp/target.json", "/tmp/source.json", map[string]string{"hello": "Bonjour"}, nil)
	if err == nil {
		t.Fatalf("expected joined fallback error")
	}
	if !strings.Contains(err.Error(), "unexpected end of JSON input") {
		t.Fatalf("expected json syntax error text, got %v", err)
	}
	if !strings.Contains(err.Error(), "fallback template") {
		t.Fatalf("expected fallback template context, got %v", err)
	}
}
