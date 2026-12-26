package icuparser

import (
	"strconv"
	"strings"
)

// PlaceholderCountMismatch reports a placeholder or tag that a translation uses
// more or fewer times than the source, within one part of the message.
type PlaceholderCountMismatch struct {
	// Token is the placeholder as written in the message, for example {name} or <b>.
	Token string
	// Location names the plural or select branch the counts were taken from,
	// for example "the few form of {count}". It is empty outside plural and select blocks.
	Location string
	Expected int
	Got      int
}

// String formats the mismatch as "{name}: expected 1, got 2", with the branch when there is one.
func (m PlaceholderCountMismatch) String() string {
	var b strings.Builder
	b.WriteString(m.Token)
	if m.Location != "" {
		b.WriteString(" in ")
		b.WriteString(m.Location)
	}
	b.WriteString(": expected ")
	b.WriteString(strconv.Itoa(m.Expected))
	b.WriteString(", got ")
	b.WriteString(strconv.Itoa(m.Got))
	return b.String()
}

// PlaceholderCountMismatches compares how many times each placeholder and tag
// appears in source and translation.
//
// Counts are compared per branch, never over the whole message, because a
// plural or select repeats its placeholders in every branch and the target
// locale can have more plural forms than the source:
//
//   - outside plural and select blocks, against the source outside its blocks;
//   - inside a branch, against the source's branch with the same selector;
//   - inside a branch the source lacks (few, many, =0, …), against the source's other.
//
// A plural's own argument and # are not counted inside its branches: a
// translation may write # or {count}, or leave the number out of a form.
// Blocks that do not line up with the source are skipped; the ICU parity check
// reports those. It returns an error when either message cannot be parsed.
func PlaceholderCountMismatches(source, translated string, opts InvariantOptions) ([]PlaceholderCountMismatch, error) {
	srcElems, err := parseForInvariant(source, opts)
	if err != nil {
		return nil, err
	}
	tgtElems, err := parseForInvariant(translated, opts)
	if err != nil {
		return nil, err
	}
	src := buildCountScope(srcElems, nil)
	tgt := buildCountScope(tgtElems, nil)
	var out []PlaceholderCountMismatch
	compareCountScopes(src, tgt, "", &out)
	return out, nil
}

func parseForInvariant(s string, opts InvariantOptions) ([]Element, error) {
	if !strings.ContainsAny(s, "{#<}'") {
		return nil, nil
	}
	elems, err := Parse(s, nil)
	if err == nil {
		return elems, nil
	}
	if opts.StrictICU {
		return nil, err
	}
	return Parse(normalizeMustachePlaceholders(s), nil)
}

type countScope struct {
	counts map[string]int
	// order keeps tokens in first-seen order so findings are stable.
	order  []string
	blocks []*countBlock
}

type countBlock struct {
	arg       string
	kind      string
	selectors []string
	options   map[string]*countScope
}

func (s *countScope) add(token string) {
	if s.counts == nil {
		s.counts = map[string]int{}
	}
	if _, ok := s.counts[token]; !ok {
		s.order = append(s.order, token)
	}
	s.counts[token]++
}

func buildCountScope(elems []Element, pluralArgs []string) *countScope {
	scope := &countScope{}
	collectCounts(elems, scope, pluralArgs)
	return scope
}

func collectCounts(elems []Element, scope *countScope, pluralArgs []string) {
	for _, el := range elems {
		switch v := el.(type) {
		case ArgumentElement:
			addArgumentCount(scope, v.Value, pluralArgs)
		case NumberElement:
			addArgumentCount(scope, v.Value, pluralArgs)
		case DateElement:
			addArgumentCount(scope, v.Value, pluralArgs)
		case TimeElement:
			addArgumentCount(scope, v.Value, pluralArgs)
		case TagElement:
			scope.add("<" + v.Value + ">")
			collectCounts(v.Children, scope, pluralArgs)
		case SelectElement:
			block := &countBlock{arg: v.Value, kind: "select", options: map[string]*countScope{}}
			for _, opt := range v.Options {
				block.selectors = append(block.selectors, opt.Selector)
				block.options[opt.Selector] = buildCountScope(opt.Value, pluralArgs)
			}
			scope.blocks = append(scope.blocks, block)
		case PluralElement:
			kind := "plural"
			if v.Type() == TypeSelectOrdinal {
				kind = "selectordinal"
			}
			nested := append(append([]string(nil), pluralArgs...), v.Value)
			block := &countBlock{arg: v.Value, kind: kind, options: map[string]*countScope{}}
			for _, opt := range v.Options {
				block.selectors = append(block.selectors, opt.Selector)
				block.options[opt.Selector] = buildCountScope(opt.Value, nested)
			}
			scope.blocks = append(scope.blocks, block)
		}
	}
}

func addArgumentCount(scope *countScope, arg string, pluralArgs []string) {
	if !isPlaceholderName(arg) {
		return
	}
	for _, pluralArg := range pluralArgs {
		if arg == pluralArg {
			return
		}
	}
	scope.add("{" + arg + "}")
}

func compareCountScopes(src, tgt *countScope, location string, out *[]PlaceholderCountMismatch) {
	for _, token := range src.order {
		if got := tgt.counts[token]; got != src.counts[token] {
			*out = append(*out, PlaceholderCountMismatch{Token: token, Location: location, Expected: src.counts[token], Got: got})
		}
	}
	for _, token := range tgt.order {
		if _, ok := src.counts[token]; !ok {
			*out = append(*out, PlaceholderCountMismatch{Token: token, Location: location, Expected: 0, Got: tgt.counts[token]})
		}
	}

	used := make([]bool, len(src.blocks))
	for _, tgtBlock := range tgt.blocks {
		srcIndex := -1
		for i, srcBlock := range src.blocks {
			if !used[i] && srcBlock.arg == tgtBlock.arg && srcBlock.kind == tgtBlock.kind {
				srcIndex = i
				break
			}
		}
		if srcIndex < 0 {
			continue
		}
		used[srcIndex] = true
		srcBlock := src.blocks[srcIndex]
		for _, selector := range tgtBlock.selectors {
			srcOption, ok := srcBlock.options[selector]
			if !ok {
				srcOption, ok = srcBlock.options["other"]
			}
			if !ok {
				continue
			}
			compareCountScopes(srcOption, tgtBlock.options[selector], branchLocation(location, tgtBlock, selector), out)
		}
	}
}

func branchLocation(parent string, block *countBlock, selector string) string {
	noun := "form"
	if block.kind == "select" {
		noun = "option"
	}
	here := "the " + selector + " " + noun + " of {" + block.arg + "}"
	if parent == "" {
		return here
	}
	return here + ", inside " + parent
}
