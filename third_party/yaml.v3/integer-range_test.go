package yaml

import (
	"math"
	"testing"
)

func TestDecodeFloatOutsideInt64Range(t *testing.T) {
	for _, in := range []string{"9223372036854775808.0", "-1e300", "1e300"} {
		var got int64
		if err := Unmarshal([]byte(in), &got); err == nil {
			t.Errorf("%s was decoded as %d, want an error", in, got)
		}
	}
	var got int64
	if err := Unmarshal([]byte("-9223372036854775808.0"), &got); err != nil || got != math.MinInt64 {
		t.Errorf("got %d, %v, want the smallest int64", got, err)
	}
}

func TestDecodeLargeNegativeBinaryAndOctal(t *testing.T) {
	for in, want := range map[string]int64{
		"-0b1000000000000000000000000000000000000000": -1 << 39,
		"-0o10000000000000":                           -1 << 39,
		"-0b101":                                      -5,
		"-0o17":                                       -15,
	} {
		var got int64
		if err := Unmarshal([]byte(in), &got); err != nil || got != want {
			t.Errorf("%s was decoded as %d, %v, want %d", in, got, err, want)
		}
	}
}
