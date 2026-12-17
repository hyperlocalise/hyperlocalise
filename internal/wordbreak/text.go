package wordbreak

import "unicode/utf16"

// utext is ICU's UText over a UTF-16 string, the way V8 hands text to the break iterator:
// native indexes are UTF-16 code units.
type utext struct {
	s []uint16
	i int
}

func isLead(u uint16) bool  { return u >= 0xD800 && u <= 0xDBFF }
func isTrail(u uint16) bool { return u >= 0xDC00 && u <= 0xDFFF }

// char32At is the code point starting at index i of s, -1 outside it. An unpaired surrogate
// is returned as itself.
func char32At(s []uint16, i int) int {
	if i < 0 || i >= len(s) {
		return -1
	}
	u := s[i]
	if isLead(u) && i+1 < len(s) && isTrail(s[i+1]) {
		return int(utf16.DecodeRune(rune(u), rune(s[i+1])))
	}
	return int(u)
}

// moveIndex32 is the index n code points after i, stopping at the end of s.
func moveIndex32(s []uint16, i, n int) int {
	for ; n > 0 && i < len(s); n-- {
		if isLead(s[i]) && i+1 < len(s) && isTrail(s[i+1]) {
			i += 2
		} else {
			i++
		}
	}
	return i
}

// setIndex is utext_setNativeIndex: it pins i to the text and moves it off the middle of a
// surrogate pair.
func (t *utext) setIndex(i int) {
	if i < 0 {
		i = 0
	}
	if i > len(t.s) {
		i = len(t.s)
	}
	if i > 0 && i < len(t.s) && isTrail(t.s[i]) && isLead(t.s[i-1]) {
		i--
	}
	t.i = i
}

func (t *utext) current32() int { return char32At(t.s, t.i) }

func (t *utext) next32() int {
	c := char32At(t.s, t.i)
	if c >= 0 {
		t.i = moveIndex32(t.s, t.i, 1)
	}
	return c
}

func (t *utext) previous32() int {
	if t.i <= 0 {
		return -1
	}
	t.i--
	if isTrail(t.s[t.i]) && t.i > 0 && isLead(t.s[t.i-1]) {
		t.i--
	}
	return char32At(t.s, t.i)
}

func (t *utext) moveIndex32(n int) { t.i = moveIndex32(t.s, t.i, n) }
