// Command forward is the bootstrap of an e2e Lambda that calls the AI mock. The OpenAI client
// sends a key over plain HTTP to this machine only, so forward listens on E2E_FORWARD_LISTEN,
// passes every connection on to E2E_FORWARD_TARGET, and runs the real function beside it.
package main

import (
	"io"
	"log"
	"net"
	"os"
	"os/exec"
)

const handlerPath = "/var/task/handler"

func main() {
	listener, err := net.Listen("tcp", os.Getenv("E2E_FORWARD_LISTEN"))
	if err != nil {
		log.Fatalf("listen for the forwarder: %v", err)
	}
	go serve(listener, os.Getenv("E2E_FORWARD_TARGET"))

	handler := exec.Command(handlerPath)
	handler.Stdout, handler.Stderr = os.Stdout, os.Stderr
	if err := handler.Run(); err != nil {
		log.Fatalf("run the function: %v", err)
	}
}

func serve(listener net.Listener, target string) {
	for {
		client, err := listener.Accept()
		if err != nil {
			log.Fatalf("accept a connection: %v", err)
		}
		go forward(client, target)
	}
}

func forward(client net.Conn, target string) {
	defer func() { _ = client.Close() }()
	server, err := net.Dial("tcp", target)
	if err != nil {
		log.Printf("connect to %s: %v", target, err)
		return
	}
	defer func() { _ = server.Close() }()
	done := make(chan struct{}, 2)
	pipe := func(to, from net.Conn) {
		_, _ = io.Copy(to, from)
		done <- struct{}{}
	}
	go pipe(server, client)
	go pipe(client, server)
	// Either side closing ends the connection.
	<-done
}
