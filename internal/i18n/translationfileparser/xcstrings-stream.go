package translationfileparser

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strings"
)

// A string catalog can hold hundreds of thousands of strings, and one decoded string takes many
// times its size in the file. The functions here decode one string at a time, so memory use
// follows the size of the file and of its translations, not the number of strings.

// errXCStringsNotStreamable means the catalog has to be decoded whole: it repeats a key, or it is
// not a valid catalog and decoding it whole gives the error to report.
var errXCStringsNotStreamable = errors.New("xcstrings: catalog cannot be read one string at a time")

// checkXCStringsStream reads a catalog once and returns its source language, which may come after
// the strings. It returns errXCStringsNotStreamable when the catalog has to be decoded whole.
func checkXCStringsStream(content []byte) (string, error) {
	dec := json.NewDecoder(bytes.NewReader(trimUTF8BOM(content)))
	var raw json.RawMessage
	sourceLanguage := ""
	hasStrings := false
	err := eachJSONMember(dec, func(key string) error {
		if key == "strings" {
			hasStrings = true
			return eachJSONMember(dec, func(string) error { return dec.Decode(&raw) })
		}
		var value any
		if err := dec.Decode(&value); err != nil {
			return err
		}
		if key == "sourceLanguage" {
			sourceLanguage, _ = value.(string)
		}
		return nil
	})
	if err != nil || !hasStrings {
		return "", errXCStringsNotStreamable
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return "", errXCStringsNotStreamable
	}
	return strings.TrimSpace(sourceLanguage), nil
}

// eachJSONMember calls visit with every key of the object dec is at. visit must read the value. It
// returns errXCStringsNotStreamable when there is no object or a key repeats.
func eachJSONMember(dec *json.Decoder, visit func(key string) error) error {
	seen := map[string]struct{}{}
	return walkJSONMembers(dec, func(key string) error {
		if _, repeated := seen[key]; repeated {
			return errXCStringsNotStreamable
		}
		seen[key] = struct{}{}
		return visit(key)
	})
}

// walkJSONMembers is eachJSONMember without the check for repeated keys.
func walkJSONMembers(dec *json.Decoder, visit func(key string) error) error {
	open, err := dec.Token()
	if err != nil {
		return err
	}
	if open != json.Delim('{') {
		return errXCStringsNotStreamable
	}
	for dec.More() {
		token, err := dec.Token()
		if err != nil {
			return err
		}
		key, ok := token.(string)
		if !ok {
			return errXCStringsNotStreamable
		}
		if err := visit(key); err != nil {
			return err
		}
	}
	_, err = dec.Token()
	return err
}

// eachXCStringsEntry calls visit with every string of a catalog and returns the source language.
// The strings come one at a time when the catalog allows it.
func eachXCStringsEntry(content []byte, visit func(sourceLanguage, key string, entry any) error) error {
	sourceLanguage, err := checkXCStringsStream(content)
	if err != nil {
		return eachXCStringsEntryOfWhole(content, visit)
	}
	dec := json.NewDecoder(bytes.NewReader(trimUTF8BOM(content)))
	dec.UseNumber()
	return walkJSONMembers(dec, func(name string) error {
		if name != "strings" {
			var skipped any
			return dec.Decode(&skipped)
		}
		return walkJSONMembers(dec, func(key string) error {
			var entry any
			if err := dec.Decode(&entry); err != nil {
				return err
			}
			return visit(sourceLanguage, key, entry)
		})
	})
}

func eachXCStringsEntryOfWhole(content []byte, visit func(sourceLanguage, key string, entry any) error) error {
	root, err := decodeXCStringsObject(content)
	if err != nil {
		return err
	}
	stringsNode, err := xcstringsObjectField(root, "strings")
	if err != nil {
		return err
	}
	sourceLanguage, _ := root["sourceLanguage"].(string)
	sourceLanguage = strings.TrimSpace(sourceLanguage)
	for key, entry := range stringsNode {
		if err := visit(sourceLanguage, key, entry); err != nil {
			return err
		}
	}
	return nil
}

// marshalXCStringsStream writes the same file as marshalXCStrings for a catalog that is its own
// source. It returns errXCStringsNotStreamable when the catalog has to be decoded whole.
func marshalXCStringsStream(template []byte, values map[string]string, sourceLocale, targetLocale string) ([]byte, error) {
	sourceLanguage, err := checkXCStringsStream(template)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(sourceLocale) == "" {
		sourceLocale = sourceLanguage
	}
	separator := xcstringsSeparator(template)

	// Two decoders go through the file side by side: one reads the values, the other the order of
	// their keys.
	dec := json.NewDecoder(bytes.NewReader(trimUTF8BOM(template)))
	dec.UseNumber()
	orderDec := json.NewDecoder(bytes.NewReader(trimUTF8BOM(template)))

	var buf bytes.Buffer
	buf.Grow(xcstringsOutputSize(template, values))
	readValue := func() (any, *jsonKeyOrder, error) {
		var value any
		if err := dec.Decode(&value); err != nil {
			return nil, nil, err
		}
		order, err := readJSONKeyOrder(orderDec)
		return value, order, err
	}
	// writeMembers writes the object both decoders are at.
	writeMembers := func(indent string, member func(key, indent string) error) error {
		if _, err := orderDec.Token(); err != nil {
			return err
		}
		inner := indent + jsonIndentUnit
		empty := true
		err := walkJSONMembers(dec, func(key string) error {
			if _, err := orderDec.Token(); err != nil {
				return err
			}
			if empty {
				buf.WriteString("{\n")
			} else {
				buf.WriteString(",\n")
			}
			empty = false
			buf.WriteString(inner)
			if err := writeJSONScalar(&buf, key, inner); err != nil {
				return err
			}
			buf.WriteString(separator)
			return member(key, inner)
		})
		if err != nil {
			return err
		}
		if empty {
			buf.WriteString("{}")
		} else {
			buf.WriteString("\n" + indent + "}")
		}
		_, err = orderDec.Token()
		return err
	}

	err = writeMembers("", func(name, indent string) error {
		if name != "strings" {
			value, order, err := readValue()
			if err != nil {
				return err
			}
			return writeOrderedJSON(&buf, value, order, indent, separator)
		}
		return writeMembers(indent, func(key, indent string) error {
			value, order, err := readValue()
			if err != nil {
				return err
			}
			entry, err := xcstringsObjectValue(value, "source strings."+key)
			if err != nil {
				return err
			}
			if err := translateXCStringsEntry(key, entry, entry, values, sourceLocale, targetLocale); err != nil {
				return err
			}
			return writeOrderedJSON(&buf, entry, order, indent, separator)
		})
	})
	if err != nil {
		return nil, err
	}
	buf.WriteByte('\n')
	return buf.Bytes(), nil
}

// xcstringsOutputSize estimates the size of the written catalog, so its buffer is not copied each
// time it grows.
func xcstringsOutputSize(template []byte, values map[string]string) int {
	// What Xcode writes around the text of one new localization.
	const localizationBytes = 190
	size := len(template) + len(values)*localizationBytes
	for _, value := range values {
		size += len(value)
	}
	return size
}
