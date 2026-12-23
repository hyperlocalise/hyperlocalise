package webhookendpoint

import (
	"net/netip"
	"net/url"
	"strings"
)

// MaxURLLength is the longest endpoint URL a workspace may save.
const MaxURLLength = 2048

// ValidateURL accepts HTTPS on a public host only and returns the normalized URL. The delivery
// worker checks the address again, with DNS, on every send.
func ValidateURL(value string) (string, error) {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" || len(trimmed) > MaxURLLength {
		return "", ErrURLInvalid
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", ErrURLInvalid
	}
	if parsed.Scheme != "https" || parsed.User != nil || isBlockedHost(parsed.Hostname()) {
		return "", ErrURLInvalid
	}
	normalized := parsed.String()
	if len(normalized) > MaxURLLength {
		return "", ErrURLInvalid
	}
	return normalized, nil
}

func isBlockedHost(hostname string) bool {
	normalized := normalizeHostname(hostname)
	if normalized == "" || normalized == "localhost" || strings.HasSuffix(normalized, ".localhost") {
		return true
	}
	address, err := netip.ParseAddr(normalized)
	if err != nil {
		// The delivery worker reads 2130706433, 127.1 and 0x7f.0.0.1 as 127.0.0.1.
		return strings.Contains(normalized, ":") || endsInNumber(normalized)
	}
	if address.Is4() {
		return isBlockedIPv4(address.As4())
	}
	return address.Zone() != "" || isBlockedIPv6(address.String())
}

func normalizeHostname(hostname string) string {
	lower := strings.ToLower(hostname)
	if strings.HasPrefix(lower, "[") && strings.HasSuffix(lower, "]") {
		lower = lower[1 : len(lower)-1]
	}
	return strings.TrimSuffix(lower, ".")
}

// endsInNumber reports whether the last label is a decimal or 0x number. The URL standard reads such
// a host as an IPv4 address, never as a name: https://url.spec.whatwg.org/#ends-in-a-number-checker.
func endsInNumber(hostname string) bool {
	last := hostname[strings.LastIndex(hostname, ".")+1:]
	if hex, ok := strings.CutPrefix(last, "0x"); ok {
		return strings.Trim(hex, "0123456789abcdef") == ""
	}
	return last != "" && strings.Trim(last, "0123456789") == ""
}

func isBlockedIPv4(octets [4]byte) bool {
	first, second, third := octets[0], octets[1], octets[2]
	return first == 0 || first == 10 || first == 127 || first >= 224 ||
		(first == 100 && second >= 64 && second <= 127) ||
		(first == 169 && second == 254) ||
		(first == 172 && second >= 16 && second <= 31) ||
		(first == 192 && second == 0) ||
		(first == 192 && second == 168) ||
		(first == 198 && (second == 18 || second == 19 || (second == 51 && third == 100))) ||
		(first == 203 && second == 0 && third == 113)
}

// isBlockedIPv6 takes the address in its short form.
func isBlockedIPv6(hostname string) bool {
	return hostname == "::" || hostname == "::1" ||
		strings.HasPrefix(hostname, "::ffff:") ||
		strings.HasPrefix(hostname, "64:ff9b:") ||
		strings.HasPrefix(hostname, "100:") ||
		strings.HasPrefix(hostname, "2001:2:") ||
		strings.HasPrefix(hostname, "2001:db8:") ||
		strings.HasPrefix(hostname, "fc") ||
		strings.HasPrefix(hostname, "fd") ||
		strings.HasPrefix(hostname, "fe8") ||
		strings.HasPrefix(hostname, "fe9") ||
		strings.HasPrefix(hostname, "fea") ||
		strings.HasPrefix(hostname, "feb")
}
