package wordbreak

// trieResult is UStringTrieResult.
type trieResult int

const (
	trieNoMatch trieResult = iota
	trieNoValue
	trieFinalValue
	trieIntermediateValue
)

func (r trieResult) hasValue() bool { return r >= trieFinalValue }

// ucharsTrie ports ICU's UCharsTrie reader (ucharstrie.h, ucharstrie.cpp): the parts a
// dictionary match uses. pos is -1 once the trie stops matching.
type ucharsTrie struct {
	data      []uint16
	pos       int
	remaining int
}

const (
	ucMaxBranchLinearSubNodeLength = 5
	ucMinLinearMatch               = 0x30
	ucMinValueLead                 = 0x40
	ucNodeTypeMask                 = ucMinValueLead - 1
	ucValueIsFinal                 = 0x8000
	ucMinTwoUnitValueLead          = 0x4000
	ucThreeUnitValueLead           = 0x7fff
	ucMinTwoUnitNodeValueLead      = 0x4040
	ucThreeUnitNodeValueLead       = 0x7fc0
	ucMinTwoUnitDeltaLead          = 0xfc00
	ucThreeUnitDeltaLead           = 0xffff
)

func (t *ucharsTrie) at(pos int) int { return int(t.data[pos]) }

func (t *ucharsTrie) readValue(pos, lead int) int {
	switch {
	case lead < ucMinTwoUnitValueLead:
		return lead
	case lead < ucThreeUnitValueLead:
		return ((lead - ucMinTwoUnitValueLead) << 16) | t.at(pos)
	default:
		return (t.at(pos) << 16) | t.at(pos+1)
	}
}

func (t *ucharsTrie) readNodeValue(pos, lead int) int {
	switch {
	case lead < ucMinTwoUnitNodeValueLead:
		return (lead >> 6) - 1
	case lead < ucThreeUnitNodeValueLead:
		return (((lead & 0x7fc0) - ucMinTwoUnitNodeValueLead) << 10) | t.at(pos)
	default:
		return (t.at(pos) << 16) | t.at(pos+1)
	}
}

func skipUCharsValue(pos, lead int) int {
	if lead >= ucMinTwoUnitValueLead {
		if lead < ucThreeUnitValueLead {
			pos++
		} else {
			pos += 2
		}
	}
	return pos
}

func (t *ucharsTrie) skipValueAt(pos int) int {
	lead := t.at(pos)
	return skipUCharsValue(pos+1, lead&0x7fff)
}

func skipUCharsNodeValue(pos, lead int) int {
	if lead >= ucMinTwoUnitNodeValueLead {
		if lead < ucThreeUnitNodeValueLead {
			pos++
		} else {
			pos += 2
		}
	}
	return pos
}

func (t *ucharsTrie) jumpByDelta(pos int) int {
	delta := t.at(pos)
	pos++
	if delta >= ucMinTwoUnitDeltaLead {
		if delta == ucThreeUnitDeltaLead {
			delta = (t.at(pos) << 16) | t.at(pos+1)
			pos += 2
		} else {
			delta = ((delta - ucMinTwoUnitDeltaLead) << 16) | t.at(pos)
			pos++
		}
	}
	return pos + delta
}

func (t *ucharsTrie) skipDelta(pos int) int {
	delta := t.at(pos)
	pos++
	if delta >= ucMinTwoUnitDeltaLead {
		if delta == ucThreeUnitDeltaLead {
			pos += 2
		} else {
			pos++
		}
	}
	return pos
}

func ucValueResult(node int) trieResult { return trieIntermediateValue - trieResult(node>>15) }

func (t *ucharsTrie) first(c int) trieResult {
	t.remaining = -1
	return t.nextImpl(0, c)
}

func (t *ucharsTrie) next(c int) trieResult {
	pos := t.pos
	if pos < 0 {
		return trieNoMatch
	}
	length := t.remaining
	if length >= 0 {
		if c == t.at(pos) {
			pos++
			length--
			t.remaining = length
			t.pos = pos
			if length < 0 {
				if node := t.at(pos); node >= ucMinValueLead {
					return ucValueResult(node)
				}
			}
			return trieNoValue
		}
		t.pos = -1
		return trieNoMatch
	}
	return t.nextImpl(pos, c)
}

func (t *ucharsTrie) nextImpl(pos, c int) trieResult {
	node := t.at(pos)
	pos++
	for {
		if node < ucMinLinearMatch {
			return t.branchNext(pos, node, c)
		} else if node < ucMinValueLead {
			length := node - ucMinLinearMatch
			if c == t.at(pos) {
				pos++
				length--
				t.remaining = length
				t.pos = pos
				if length < 0 {
					if node := t.at(pos); node >= ucMinValueLead {
						return ucValueResult(node)
					}
				}
				return trieNoValue
			}
			break
		} else if node&ucValueIsFinal != 0 {
			break
		} else {
			pos = skipUCharsNodeValue(pos, node)
			node &= ucNodeTypeMask
		}
	}
	t.pos = -1
	return trieNoMatch
}

func (t *ucharsTrie) branchNext(pos, length, c int) trieResult {
	if length == 0 {
		length = t.at(pos)
		pos++
	}
	length++
	for length > ucMaxBranchLinearSubNodeLength {
		unit := t.at(pos)
		pos++
		if c < unit {
			length >>= 1
			pos = t.jumpByDelta(pos)
		} else {
			length = length - (length >> 1)
			pos = t.skipDelta(pos)
		}
	}
	for {
		unit := t.at(pos)
		pos++
		if c == unit {
			var result trieResult
			node := t.at(pos)
			if node&ucValueIsFinal != 0 {
				result = trieFinalValue
			} else {
				pos++
				var delta int
				switch {
				case node < ucMinTwoUnitValueLead:
					delta = node
				case node < ucThreeUnitValueLead:
					delta = ((node - ucMinTwoUnitValueLead) << 16) | t.at(pos)
					pos++
				default:
					delta = (t.at(pos) << 16) | t.at(pos+1)
					pos += 2
				}
				pos += delta
				node = t.at(pos)
				if node >= ucMinValueLead {
					result = ucValueResult(node)
				} else {
					result = trieNoValue
				}
			}
			t.pos = pos
			return result
		}
		length--
		pos = t.skipValueAt(pos)
		if length <= 1 {
			break
		}
	}
	if c == t.at(pos) {
		pos++
		t.pos = pos
		if node := t.at(pos); node >= ucMinValueLead {
			return ucValueResult(node)
		}
		return trieNoValue
	}
	t.pos = -1
	return trieNoMatch
}

func (t *ucharsTrie) value() int {
	pos := t.pos
	lead := t.at(pos)
	pos++
	if lead&ucValueIsFinal != 0 {
		return t.readValue(pos, lead&0x7fff)
	}
	return t.readNodeValue(pos, lead)
}

// bytesTrie ports ICU's BytesTrie reader (bytestrie.h, bytestrie.cpp).
type bytesTrie struct {
	data      []byte
	pos       int
	remaining int
}

const (
	btMaxBranchLinearSubNodeLength = 5
	btMinLinearMatch               = 0x10
	btMinValueLead                 = 0x20
	btValueIsFinal                 = 1
	btMinOneByteValueLead          = 0x10
	btMinTwoByteValueLead          = 0x51
	btMinThreeByteValueLead        = 0x6c
	btFourByteValueLead            = 0x7e
	btMinTwoByteDeltaLead          = 0xc0
	btMinThreeByteDeltaLead        = 0xf0
	btFourByteDeltaLead            = 0xfe
)

func (t *bytesTrie) at(pos int) int { return int(t.data[pos]) }

func (t *bytesTrie) readValue(pos, lead int) int {
	switch {
	case lead < btMinTwoByteValueLead:
		return lead - btMinOneByteValueLead
	case lead < btMinThreeByteValueLead:
		return ((lead - btMinTwoByteValueLead) << 8) | t.at(pos)
	case lead < btFourByteValueLead:
		return ((lead - btMinThreeByteValueLead) << 16) | (t.at(pos) << 8) | t.at(pos+1)
	case lead == btFourByteValueLead:
		return (t.at(pos) << 16) | (t.at(pos+1) << 8) | t.at(pos+2)
	default:
		return (t.at(pos) << 24) | (t.at(pos+1) << 16) | (t.at(pos+2) << 8) | t.at(pos+3)
	}
}

func skipBytesValue(pos, lead int) int {
	if lead >= btMinTwoByteValueLead<<1 {
		switch {
		case lead < btMinThreeByteValueLead<<1:
			pos++
		case lead < btFourByteValueLead<<1:
			pos += 2
		default:
			pos += 3 + ((lead >> 1) & 1)
		}
	}
	return pos
}

func (t *bytesTrie) skipValueAt(pos int) int {
	lead := t.at(pos)
	return skipBytesValue(pos+1, lead)
}

func (t *bytesTrie) jumpByDelta(pos int) int {
	delta := t.at(pos)
	pos++
	switch {
	case delta < btMinTwoByteDeltaLead:
	case delta < btMinThreeByteDeltaLead:
		delta = ((delta - btMinTwoByteDeltaLead) << 8) | t.at(pos)
		pos++
	case delta < btFourByteDeltaLead:
		delta = ((delta - btMinThreeByteDeltaLead) << 16) | (t.at(pos) << 8) | t.at(pos+1)
		pos += 2
	case delta == btFourByteDeltaLead:
		delta = (t.at(pos) << 16) | (t.at(pos+1) << 8) | t.at(pos+2)
		pos += 3
	default:
		delta = (t.at(pos) << 24) | (t.at(pos+1) << 16) | (t.at(pos+2) << 8) | t.at(pos+3)
		pos += 4
	}
	return pos + delta
}

func (t *bytesTrie) skipDelta(pos int) int {
	delta := t.at(pos)
	pos++
	if delta >= btMinTwoByteDeltaLead {
		switch {
		case delta < btMinThreeByteDeltaLead:
			pos++
		case delta < btFourByteDeltaLead:
			pos += 2
		default:
			pos += 3 + (delta & 1)
		}
	}
	return pos
}

func btValueResult(node int) trieResult {
	return trieIntermediateValue - trieResult(node&btValueIsFinal)
}

func (t *bytesTrie) first(b int) trieResult {
	t.remaining = -1
	if b < 0 {
		b += 0x100
	}
	return t.nextImpl(0, b)
}

func (t *bytesTrie) next(b int) trieResult {
	pos := t.pos
	if pos < 0 {
		return trieNoMatch
	}
	if b < 0 {
		b += 0x100
	}
	length := t.remaining
	if length >= 0 {
		if b == t.at(pos) {
			pos++
			length--
			t.remaining = length
			t.pos = pos
			if length < 0 {
				if node := t.at(pos); node >= btMinValueLead {
					return btValueResult(node)
				}
			}
			return trieNoValue
		}
		t.pos = -1
		return trieNoMatch
	}
	return t.nextImpl(pos, b)
}

func (t *bytesTrie) nextImpl(pos, b int) trieResult {
	for {
		node := t.at(pos)
		pos++
		if node < btMinLinearMatch {
			return t.branchNext(pos, node, b)
		} else if node < btMinValueLead {
			length := node - btMinLinearMatch
			if b == t.at(pos) {
				pos++
				length--
				t.remaining = length
				t.pos = pos
				if length < 0 {
					if node := t.at(pos); node >= btMinValueLead {
						return btValueResult(node)
					}
				}
				return trieNoValue
			}
			break
		} else if node&btValueIsFinal != 0 {
			break
		} else {
			pos = skipBytesValue(pos, node)
		}
	}
	t.pos = -1
	return trieNoMatch
}

func (t *bytesTrie) branchNext(pos, length, b int) trieResult {
	if length == 0 {
		length = t.at(pos)
		pos++
	}
	length++
	for length > btMaxBranchLinearSubNodeLength {
		unit := t.at(pos)
		pos++
		if b < unit {
			length >>= 1
			pos = t.jumpByDelta(pos)
		} else {
			length = length - (length >> 1)
			pos = t.skipDelta(pos)
		}
	}
	for {
		unit := t.at(pos)
		pos++
		if b == unit {
			var result trieResult
			node := t.at(pos)
			if node&btValueIsFinal != 0 {
				result = trieFinalValue
			} else {
				pos++
				node >>= 1
				var delta int
				switch {
				case node < btMinTwoByteValueLead:
					delta = node - btMinOneByteValueLead
				case node < btMinThreeByteValueLead:
					delta = ((node - btMinTwoByteValueLead) << 8) | t.at(pos)
					pos++
				case node < btFourByteValueLead:
					delta = ((node - btMinThreeByteValueLead) << 16) | (t.at(pos) << 8) | t.at(pos+1)
					pos += 2
				case node == btFourByteValueLead:
					delta = (t.at(pos) << 16) | (t.at(pos+1) << 8) | t.at(pos+2)
					pos += 3
				default:
					delta = (t.at(pos) << 24) | (t.at(pos+1) << 16) | (t.at(pos+2) << 8) | t.at(pos+3)
					pos += 4
				}
				pos += delta
				node = t.at(pos)
				if node >= btMinValueLead {
					result = btValueResult(node)
				} else {
					result = trieNoValue
				}
			}
			t.pos = pos
			return result
		}
		length--
		pos = t.skipValueAt(pos)
		if length <= 1 {
			break
		}
	}
	if b == t.at(pos) {
		pos++
		t.pos = pos
		if node := t.at(pos); node >= btMinValueLead {
			return btValueResult(node)
		}
		return trieNoValue
	}
	t.pos = -1
	return trieNoMatch
}

func (t *bytesTrie) value() int {
	pos := t.pos
	lead := t.at(pos)
	return t.readValue(pos+1, lead>>1)
}
