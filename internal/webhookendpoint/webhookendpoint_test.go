package webhookendpoint

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidateURL(t *testing.T) {
	t.Parallel()
	got, err := ValidateURL("  https://hooks.example.com/in  ")
	require.NoError(t, err)
	require.Equal(t, "https://hooks.example.com/in", got)
	for _, raw := range []string{
		"http://hooks.example.com/in", "https://127.0.0.1/hook", "https://localhost/hook",
		"https://a.localhost/hook", "https://10.0.0.8/hook", "https://172.20.0.1/hook",
		"https://192.168.1.1/hook", "https://169.254.169.254/latest", "https://[::1]/hook",
		"https://[fd00::1]/hook", "https://[::ffff:7f00:1]/hook", "not-a-url",
		"https://user:pass@hooks.example.com/in", "",
		// Other ways to write a private address, which the delivery worker would refuse.
		"https://2130706433/hook", "https://127.1/hook", "https://0x7f.0.0.1/hook",
		"https://0177.0.0.1/hook", "https://127.0.0.1./hook", "https://[0:0:0:0:0:0:0:1]/hook",
		"https://[0:0:0:0:0:ffff:7f00:1]/hook", "https://[fe80::1%25eth0]/hook",
	} {
		_, err := ValidateURL(raw)
		require.ErrorIs(t, err, ErrURLInvalid, raw)
	}
	for _, raw := range []string{
		"https://8.8.8.8/hook", "https://[2606:4700:4700::1111]/hook", "https://hooks.example.com:8443/in",
		"https://1.hooks4.example/in", "https://fc.example.com/in", "https://10.0.0.8.example.com/in",
	} {
		_, err := ValidateURL(raw)
		require.NoError(t, err, raw)
	}
}

func TestNormalizeEventTypes(t *testing.T) {
	t.Parallel()
	got, ok := NormalizeEventTypes([]string{"job.created", "job.created", "job.status_changed"})
	require.True(t, ok)
	require.Equal(t, []string{"job.created", "job.status_changed"}, got)
	_, ok = NormalizeEventTypes([]string{"job.deleted"})
	require.False(t, ok)
	got, ok = NormalizeEventTypes(nil)
	require.True(t, ok)
	require.Empty(t, got)
}

func TestParseEndpointID(t *testing.T) {
	t.Parallel()
	id, err := ParseEndpointID("6BDBB520-09DF-4A47-A3AF-6DB444649E3A")
	require.NoError(t, err)
	require.Equal(t, "6bdbb520-09df-4a47-a3af-6db444649e3a", id)
	_, err = ParseEndpointID("nope")
	require.ErrorIs(t, err, ErrNotFound)
}

func TestMintedSecretValidate(t *testing.T) {
	t.Parallel()
	encrypted := json.RawMessage(`{"algorithm":"aes-256-gcm","keyVersion":1,"ciphertext":"c","iv":"i","authTag":"a"}`)
	require.NoError(t, MintedSecret{Secret: "whsec_ok", Encrypted: encrypted}.Validate())
	require.ErrorIs(t, MintedSecret{Secret: "whsec_", Encrypted: encrypted}.Validate(), ErrSecretEncryptionFailed)
	require.ErrorIs(t, MintedSecret{Secret: "whsec_ok", Encrypted: json.RawMessage(`{"algorithm":"aes-128"}`)}.Validate(), ErrSecretEncryptionFailed)
}

func TestTrimmedOrNil(t *testing.T) {
	t.Parallel()
	blank := "  "
	value := " CI "
	require.Nil(t, TrimmedOrNil(nil))
	require.Nil(t, TrimmedOrNil(&blank))
	require.Equal(t, "CI", *TrimmedOrNil(&value))
}
