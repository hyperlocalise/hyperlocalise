package translationfileparser

import (
	"bytes"
	"encoding/json"
	"io"
	"slices"
	"strings"

	"github.com/tidwall/jsonc"
)

// MarshalJSONIndent encodes v as indented JSON with a trailing newline.
// HTML-sensitive characters (<, >, &) are not escaped so locale files with
// ICU rich-text tags remain readable in version control.
func MarshalJSONIndent(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// MarshalJSONIndentInTemplateOrder is MarshalJSONIndent with each object's keys in the order
// they have at the same path in template (JSON or JSONC), instead of sorted. Keys the template
// does not have follow, sorted. A template that cannot be read gives sorted keys.
func MarshalJSONIndentInTemplateOrder(v any, template []byte) ([]byte, error) {
	return marshalJSONInTemplateOrder(v, template, ": ")
}

// marshalJSONInTemplateOrder is MarshalJSONIndentInTemplateOrder with a chosen
// separator between each key and its value, such as Xcode's " : ".
func marshalJSONInTemplateOrder(v any, template []byte, separator string) ([]byte, error) {
	order, err := readJSONKeyOrder(json.NewDecoder(bytes.NewReader(jsonc.ToJSON(trimUTF8BOM(template)))))
	if err != nil {
		order = nil
	}
	var buf bytes.Buffer
	if err := writeOrderedJSON(&buf, v, order, "", separator); err != nil {
		return nil, err
	}
	buf.WriteByte('\n')
	return buf.Bytes(), nil
}

// jsonKeyOrder is the key order of one JSON value: an object's keys and each child's order,
// or an array's items.
type jsonKeyOrder struct {
	keys     []string
	children map[string]*jsonKeyOrder
	items    []*jsonKeyOrder
}

func readJSONKeyOrder(dec *json.Decoder) (*jsonKeyOrder, error) {
	token, err := dec.Token()
	if err != nil {
		return nil, err
	}
	delim, ok := token.(json.Delim)
	if !ok {
		return nil, nil
	}
	order := &jsonKeyOrder{}
	switch delim {
	case '{':
		order.children = map[string]*jsonKeyOrder{}
		for dec.More() {
			keyToken, err := dec.Token()
			if err != nil {
				return nil, err
			}
			key, _ := keyToken.(string)
			child, err := readJSONKeyOrder(dec)
			if err != nil {
				return nil, err
			}
			if _, seen := order.children[key]; !seen {
				order.keys = append(order.keys, key)
			}
			order.children[key] = child
		}
	case '[':
		for dec.More() {
			child, err := readJSONKeyOrder(dec)
			if err != nil {
				return nil, err
			}
			order.items = append(order.items, child)
		}
	}
	if _, err := dec.Token(); err != nil && err != io.EOF {
		return nil, err
	}
	return order, nil
}

func (o *jsonKeyOrder) child(key string) *jsonKeyOrder {
	if o == nil {
		return nil
	}
	return o.children[key]
}

func (o *jsonKeyOrder) item(index int) *jsonKeyOrder {
	if o == nil || index >= len(o.items) {
		return nil
	}
	return o.items[index]
}

// orderedKeys lists value's keys in template order, then the keys the template lacks, sorted.
func (o *jsonKeyOrder) orderedKeys(value map[string]any) []string {
	keys := make([]string, 0, len(value))
	placed := make(map[string]struct{}, len(value))
	if o != nil {
		for _, key := range o.keys {
			if _, ok := value[key]; ok {
				keys = append(keys, key)
				placed[key] = struct{}{}
			}
		}
	}
	rest := make([]string, 0, len(value)-len(keys))
	for key := range value {
		if _, ok := placed[key]; !ok {
			rest = append(rest, key)
		}
	}
	slices.Sort(rest)
	return append(keys, rest...)
}

const jsonIndentUnit = "  "

func writeOrderedJSON(buf *bytes.Buffer, v any, order *jsonKeyOrder, indent, separator string) error {
	switch typed := v.(type) {
	case map[string]any:
		if len(typed) == 0 {
			buf.WriteString("{}")
			return nil
		}
		inner := indent + jsonIndentUnit
		buf.WriteString("{\n")
		for index, key := range order.orderedKeys(typed) {
			if index > 0 {
				buf.WriteString(",\n")
			}
			buf.WriteString(inner)
			if err := writeJSONScalar(buf, key, inner); err != nil {
				return err
			}
			buf.WriteString(separator)
			if err := writeOrderedJSON(buf, typed[key], order.child(key), inner, separator); err != nil {
				return err
			}
		}
		buf.WriteString("\n" + indent + "}")
		return nil
	case []any:
		if len(typed) == 0 {
			buf.WriteString("[]")
			return nil
		}
		inner := indent + jsonIndentUnit
		buf.WriteString("[\n")
		for index, item := range typed {
			if index > 0 {
				buf.WriteString(",\n")
			}
			buf.WriteString(inner)
			if err := writeOrderedJSON(buf, item, order.item(index), inner, separator); err != nil {
				return err
			}
		}
		buf.WriteString("\n" + indent + "]")
		return nil
	default:
		return writeJSONScalar(buf, v, indent)
	}
}

// writeJSONScalar writes any other value as MarshalJSONIndent would at this depth.
func writeJSONScalar(buf *bytes.Buffer, v any, indent string) error {
	var encoded bytes.Buffer
	enc := json.NewEncoder(&encoded)
	enc.SetIndent(indent, jsonIndentUnit)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return err
	}
	buf.WriteString(strings.TrimSuffix(encoded.String(), "\n"))
	return nil
}
