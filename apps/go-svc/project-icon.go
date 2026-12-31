package main

import (
	"encoding/json"
	"regexp"
)

// Project icons: an icon or an emoji on a pastel color. Glossaries and saved views have one too. Keep the color keys and limits in step
// with apps/hyperlocalise-web/src/packages/projects/choosing-project-icons/project-icon.ts.

const maxProjectIconValueLength = 32

var projectIconColors = map[string]struct{}{
	"rose":       {},
	"peach":      {},
	"butter":     {},
	"mint":       {},
	"sage":       {},
	"sky":        {},
	"periwinkle": {},
	"lavender":   {},
	"blush":      {},
	"stone":      {},
}

var projectIconNamePattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

type projectIcon struct {
	Type  string `json:"type"`
	Name  string `json:"name,omitempty"`
	Emoji string `json:"emoji,omitempty"`
	Color string `json:"color"`
}

// decodeProjectIcon reads the icon field of a project, glossary or saved view update. It returns nil for JSON null,
// which clears the icon, and false when the value is not a valid icon.
func decodeProjectIcon(raw json.RawMessage) (*projectIcon, bool) {
	var icon *projectIcon
	if err := json.Unmarshal(raw, &icon); err != nil {
		return nil, false
	}
	if icon == nil {
		return nil, true
	}
	if _, ok := projectIconColors[icon.Color]; !ok {
		return nil, false
	}
	switch icon.Type {
	case "icon":
		if icon.Emoji != "" || len(icon.Name) > maxProjectIconValueLength || !projectIconNamePattern.MatchString(icon.Name) {
			return nil, false
		}
	case "emoji":
		if icon.Name != "" || icon.Emoji == "" || utf16Length(icon.Emoji) > maxProjectIconValueLength {
			return nil, false
		}
	default:
		return nil, false
	}
	return icon, true
}

// storedProjectIcon reads an icon column. It returns nil for one that is empty or not valid.
func storedProjectIcon(raw []byte) *projectIcon {
	if len(raw) == 0 {
		return nil
	}
	icon, _ := decodeProjectIcon(raw)
	return icon
}
