package testenv

import "sync"

// AtOnce runs all calls at the same time and waits for them.
func AtOnce(calls int, run func(call int)) {
	start := make(chan struct{})
	var wg sync.WaitGroup
	for call := range calls {
		wg.Go(func() {
			<-start
			run(call)
		})
	}
	close(start)
	wg.Wait()
}
