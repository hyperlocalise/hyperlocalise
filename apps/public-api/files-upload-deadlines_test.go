package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestExtendUploadDeadlinesOutlastsServerTimeouts(t *testing.T) {
	const serverTimeout = 100 * time.Millisecond
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Has("extend") {
			extendUploadDeadlines(w)
		}
		body, err := io.ReadAll(r.Body)
		if err != nil {
			return
		}
		time.Sleep(2 * serverTimeout)
		_, _ = w.Write(body)
	})
	server := httptest.NewUnstartedServer(handler)
	server.Config.ReadTimeout = serverTimeout
	server.Config.WriteTimeout = serverTimeout
	server.Start()
	t.Cleanup(server.Close)

	slowBody := func() io.Reader {
		reader, writer := io.Pipe()
		go func() {
			_, _ = writer.Write([]byte("hello "))
			time.Sleep(2 * serverTimeout)
			_, _ = writer.Write([]byte("world"))
			_ = writer.Close()
		}()
		return reader
	}
	post := func(url string) string {
		res, err := server.Client().Post(url, "text/plain", slowBody())
		if err != nil {
			return ""
		}
		defer func() { _ = res.Body.Close() }()
		got, _ := io.ReadAll(res.Body)
		return string(got)
	}

	require.Equal(t, "hello world", post(server.URL+"?extend=1"))
	require.NotEqual(t, "hello world", post(server.URL), "without extending, the server timeouts cut the request off")
}

func TestExtendDeadlinesWithoutConnection(t *testing.T) {
	// A recorder has no deadlines to set; the helpers must not fail on it.
	w := httptest.NewRecorder()
	extendUploadDeadlines(w)
	extendWriteDeadline(w, time.Second)
}
