//go:build !cgo_hunspell

package main

import (
	"errors"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate"
)

// openSpeller fails, so that a build without Hunspell cannot be deployed and skip spelling.
func openSpeller(string) (qavalidate.Speller, error) {
	return nil, errors.New("built without the cgo_hunspell tag")
}
