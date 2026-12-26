package translationfileparser

import (
	"bytes"
	"encoding/json"
	"io"
	"strconv"

	"github.com/tidwall/jsonc"
)

// applySourcePositions numbers entries in file order for formats whose parser returns a map
// without it. Formats it cannot read in order keep no position.
func applySourcePositions(ext string, content []byte, entries map[string]IngestEntry) map[string]IngestEntry {
	if len(entries) == 0 {
		return entries
	}
	var keys []string
	switch ext {
	case ".json":
		keys = jsonKeyPathsInOrder(trimUTF8BOM(content))
	case ".jsonc":
		keys = jsonKeyPathsInOrder(jsonc.ToJSON(trimUTF8BOM(content)))
	case ".html", ".htm":
		doc, _, err := parseHTMLDocument(content)
		if err != nil {
			return entries
		}
		keys = doc.keyOrder()
	default:
		return entries
	}
	return applyPositionsByKeyOrder(entries, keys)
}

// jsonKeyPathsInOrder lists every object and array path of a JSON document in file order,
// spelled as flattenJSON spells keys ("a.b", "a[0]"). A document it cannot read lists nothing.
func jsonKeyPathsInOrder(content []byte) []string {
	decoder := json.NewDecoder(bytes.NewReader(content))
	decoder.UseNumber()
	type frame struct {
		prefix string
		array  bool
		index  int
		// key is the object key read last, waiting for its value.
		key       string
		expectKey bool
	}
	var stack []*frame
	var paths []string
	// valuePath is where the next value sits, and records it.
	valuePath := func() string {
		if len(stack) == 0 {
			return ""
		}
		top := stack[len(stack)-1]
		var path string
		if top.array {
			path = top.prefix + "[" + strconv.Itoa(top.index) + "]"
			top.index++
		} else {
			path = top.key
			if top.prefix != "" {
				path = top.prefix + "." + top.key
			}
			top.expectKey = true
		}
		paths = append(paths, path)
		return path
	}
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			return paths
		}
		if err != nil {
			return nil
		}
		if len(stack) > 0 {
			top := stack[len(stack)-1]
			if !top.array && top.expectKey {
				if key, ok := token.(string); ok {
					top.key = key
					top.expectKey = false
					continue
				}
			}
		}
		switch typed := token.(type) {
		case json.Delim:
			switch typed {
			case '{', '[':
				path := valuePath()
				stack = append(stack, &frame{prefix: path, array: typed == '[', expectKey: typed == '{'})
			case '}', ']':
				stack = stack[:len(stack)-1]
			}
		default:
			valuePath()
		}
	}
}
