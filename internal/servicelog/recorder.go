package servicelog

import "net/http"

// ResponseRecorder records the status and size of a response.
type ResponseRecorder struct {
	http.ResponseWriter
	status int
	bytes  int64
}

// Status is the response status. net/http answers 200 when a handler writes none.
func (r *ResponseRecorder) Status() int {
	if r.status == 0 {
		return http.StatusOK
	}
	return r.status
}

// Bytes is the number of body bytes written.
func (r *ResponseRecorder) Bytes() int64 { return r.bytes }

func (r *ResponseRecorder) WriteHeader(code int) {
	// 1xx answers come before the final status, except 101, which ends the HTTP exchange.
	if r.status == 0 && (code >= http.StatusOK || code == http.StatusSwitchingProtocols) {
		r.status = code
	}
	r.ResponseWriter.WriteHeader(code)
}

func (r *ResponseRecorder) Write(b []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	n, err := r.ResponseWriter.Write(b)
	r.bytes += int64(n)
	return n, err
}

func (r *ResponseRecorder) Flush() {
	if f, ok := r.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

// Unwrap lets http.ResponseController reach the connection, for extended write deadlines.
func (r *ResponseRecorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }
