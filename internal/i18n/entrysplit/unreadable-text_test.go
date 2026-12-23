package entrysplit

import (
	"strings"
	"testing"
)

func TestExtractEntriesRefusesTextThatIsNotUTF8(t *testing.T) {
	for path, content := range map[string]string{
		"a.csv":     "key,value\ntitle,Caf\xe9\n",
		"a.json":    "{\"title\": \"Caf\xe9\"}",
		"a.php":     "<?php return ['title' => 'Caf\xe9'];",
		"a.md":      "# Caf\xe9\n",
		"a.txt":     "Caf\xe9\n",
		"a.html":    "<p>Caf\xe9</p>",
		"a.strings": "\"title\" = \"Caf\xe9\";",
		"a.po":      "msgid \"Caf\xe9\"\nmsgstr \"\"\n",
	} {
		_, err := ExtractEntries(path, []byte(content), ExtractOptions{})
		if err == nil || !strings.Contains(err.Error(), "not saved as UTF-8") {
			t.Errorf("%s: got error %v", path, err)
		}
	}
}

func TestExtractEntriesReadsOtherEncodings(t *testing.T) {
	for path, content := range map[string]string{
		"latin1.properties": "title=Caf\xe9",
		"utf16.strings":     "\xff\xfe\"\x00t\x00i\x00t\x00l\x00e\x00\"\x00=\x00\"\x00C\x00a\x00f\x00\xe9\x00\"\x00;\x00",
		// The letter is only in a comment, which is not a string.
		"comment.php": "<?php // caf\xe9\nreturn ['title' => 'Café'];",
		// The file itself has the character that stands for lost letters.
		"replaced.json": "{\"title\": \"Café\", \"odd\": \"\ufffd\"}",
	} {
		entries, err := ExtractEntries(path, []byte(content), ExtractOptions{})
		if err != nil {
			t.Errorf("%s: %v", path, err)
			continue
		}
		if got := entryText(entries["title"]); got != "Café" {
			t.Errorf("%s: got %q", path, got)
		}
	}
}
