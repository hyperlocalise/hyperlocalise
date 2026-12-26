package publicnet

import (
	"net/netip"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRoutable(t *testing.T) {
	t.Parallel()
	for address, want := range map[string]bool{
		"8.8.8.8": true, "2606:4700::1111": true,
		"127.0.0.1": false, "10.0.0.1": false, "169.254.169.254": false, "100.64.0.1": false,
		"::1": false, "::ffff:10.0.0.1": false, "2001:db8::1": false, "0.0.0.0": false,
	} {
		require.Equal(t, want, Routable(netip.MustParseAddr(address)), address)
	}
}

func TestDialContextRefusesPrivateAddresses(t *testing.T) {
	t.Parallel()
	_, err := DialContext(t.Context(), "tcp", "127.0.0.1:80")
	require.ErrorContains(t, err, "non-public address")
}
