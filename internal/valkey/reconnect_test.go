package valkey

import (
	"errors"
	"log/slog"
	"net"
	"testing"
	"time"
)

func TestNewReconnectingStartsWithoutAServer(t *testing.T) {
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := listener.Addr().String()
	if err := listener.Close(); err != nil {
		t.Fatal(err)
	}
	client, err := NewReconnecting(Config{Address: address}, 10*time.Millisecond, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	if client.Inner() != nil {
		t.Fatal("connected to nothing")
	}
	if _, err := client.Get(t.Context(), "key"); !errors.Is(err, ErrNotConnected) {
		t.Fatalf("Get error = %v", err)
	}
	if err := client.Ping(t.Context()); !errors.Is(err, ErrNotConnected) {
		t.Fatalf("Ping error = %v", err)
	}
	closed := make(chan struct{})
	go func() {
		defer close(closed)
		client.Close()
	}()
	select {
	case <-closed:
	case <-time.After(5 * time.Second):
		t.Fatal("Close did not stop the attempts")
	}
}

func TestNewReconnectingRejectsABadConfig(t *testing.T) {
	if _, err := NewReconnecting(Config{URL: "::"}, time.Second, slog.New(slog.DiscardHandler)); err == nil {
		t.Fatal("no error")
	}
}
