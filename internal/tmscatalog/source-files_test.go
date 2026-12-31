package tmscatalog

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCrowdinSourceFile(t *testing.T) {
	t.Parallel()
	const strs = `{"data":[{"data":{"id":5,"fileId":7,"identifier":"title","text":"Hello","type":"text"}}]}`
	long := strings.Repeat("a", sourceFileTextMax/2+1)
	longStrs := `{"data":[{"data":{"id":5,"text":"` + long + `"}},{"data":{"id":6,"text":"` + long + `"}}]}`
	for name, test := range map[string]struct {
		content    string
		linkStatus int
		fileStatus int
		strings    string
		text       string
		size       int64
		previewed  int
		truncated  bool
		refused    int
	}{
		"text":              {content: "\ufeff{\"a\":1}", text: `{"a":1}`, size: 10},
		"too large":         {content: strings.Repeat("a", sourceFileTextMax+1), size: sourceFileTextMax + 1},
		"not UTF-8":         {content: "caf\xe9", text: "caf\ufffd", size: 4},
		"no download":       {linkStatus: http.StatusForbidden, strings: strs, previewed: 1},
		"long strings":      {linkStatus: http.StatusForbidden, strings: longStrs, previewed: 1, truncated: true},
		"storage redirects": {fileStatus: http.StatusFound, strings: strs, previewed: 1},
		"storage refuses":   {fileStatus: http.StatusUnauthorized, strings: strs, previewed: 1},
		"nothing to show":   {linkStatus: http.StatusNotFound, strings: crowdinEmptyList, refused: http.StatusNotFound},
		"bad credentials":   {linkStatus: http.StatusUnauthorized, refused: http.StatusUnauthorized},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			var srv *httptest.Server
			srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/projects/1/files/7/download":
					if test.linkStatus != 0 {
						w.WriteHeader(test.linkStatus)
						return
					}
					_, _ = w.Write([]byte(`{"data":{"url":"` + srv.URL + `/storage/7"}}`))
				case "/storage/7":
					if r.Header.Get("Authorization") != "" {
						t.Error("the credentials were sent to the storage")
					}
					if test.fileStatus != 0 {
						w.WriteHeader(test.fileStatus)
					}
					_, _ = w.Write([]byte(test.content))
				case "/projects/1/strings":
					_, _ = w.Write([]byte(test.strings))
				default:
					t.Errorf("unexpected request %s", r.URL)
				}
			}))
			t.Cleanup(srv.Close)
			editor, err := NewStringEditor("crowdin", Credentials{BaseURL: srv.URL, HeaderName: "Authorization", HeaderValue: "x"}, srv.Client())
			if err != nil {
				t.Fatal(err)
			}
			file, err := editor.(SourceFileReader).SourceFile(t.Context(), "1", "7")
			if test.refused != 0 {
				if !providerStatus(err, test.refused) {
					t.Fatalf("file, err = %+v, %v", file, err)
				}
				return
			}
			if err != nil || deref(file.Text) != test.text || len(file.Strings) != test.previewed || file.Truncated != test.truncated {
				t.Fatalf("file, err = %+v, %v", file, err)
			}
			if test.size != 0 && (file.Size == nil || *file.Size != test.size) {
				t.Fatalf("size = %v", file.Size)
			}
		})
	}
}

func TestSmartlingSourceFile(t *testing.T) {
	t.Parallel()
	editor, _ := stringsTestEditor(t, "smartling", stringsRoutes{
		"GET /files-api/v2/projects/p1/file?fileUri=app.json": `{"a":1}`,
	})
	file, err := editor.(SourceFileReader).SourceFile(t.Context(), "p1", "app.json")
	if err != nil || deref(file.Text) != `{"a":1}` {
		t.Fatalf("file, err = %+v, %v", file, err)
	}
	for _, kind := range []string{"phrase", "lokalise"} {
		editor, _ := stringsTestEditor(t, kind, nil)
		if _, ok := editor.(SourceFileReader); ok {
			t.Errorf("%s can't read source files", kind)
		}
	}
}

func TestSafeDownloadURL(t *testing.T) {
	t.Parallel()
	const base = "http://127.0.0.1:8080/api"
	for link, want := range map[string]bool{
		"https://production-enterprise-importer.downloads.crowdin.com/7?sig=x": true,
		"http://127.0.0.1:8080/storage":                                        true,
		"http://files.crowdin.com/7":                                           false,
		"https://user:pass@files.crowdin.com/7":                                false,
		"https://localhost/7":                                                  false,
		"https://metadata.google.internal/":                                    false,
		"https://169.254.169.254/latest":                                       false,
		"https://10.0.0.1/7":                                                   false,
		"https://[::ffff:10.0.0.1]/7":                                          false,
		"https://[::1]/7":                                                      false,
		"/relative":                                                            false,
	} {
		if got := safeDownloadURL(link, base); got != want {
			t.Errorf("safeDownloadURL(%q) = %v", link, got)
		}
	}
}
