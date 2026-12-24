//go:build cgo_hunspell

package main

import (
	"github.com/hyperlocalise/hyperlocalise/internal/hunspell"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/spellcheck"
)

func openSpeller(dir string) (qavalidate.Speller, error) {
	return hunspell.OpenDictionaries(dir, spellcheck.LoadRegistry())
}
