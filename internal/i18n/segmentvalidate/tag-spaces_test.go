package segmentvalidate

import (
	"slices"
	"strings"
	"testing"
)

func TestTagSpacesCheck(t *testing.T) {
	const open, closed = "\x1eHLHTPH_0123456789AB_0\x1f", "\x1eHLHTPH_0123456789AB_1\x1f"
	const same = ""
	tests := []struct {
		name, locale, source, target string
		// want holds what the message must name, in order. Empty means no finding.
		want string
	}{
		{"same spaces", "fr", "Click <b>Save</b> now", "Cliquez sur <b>Enregistrer</b> maintenant", same},
		{"missing before", "fr", "Click <b>Save</b> now", "Cliquez sur<b>Enregistrer</b> maintenant", "missing space before <b>"},
		{"missing after", "fr", "Click <b>Save</b> now", "Cliquez sur <b>Enregistrer</b>maintenant", "missing space after </b>"},
		{"missing on both sides", "de", "Click <b>Save</b> now", "Jetzt<b>Speichern</b>klicken", "missing space before <b>, missing space after </b>"},
		{"missing where the source starts with the tag", "de", "<b>Save</b> now", "Jetzt<b>speichern</b>", "missing space before <b>"},
		{"missing where the source ends the sentence", "de", "Click <b>Save</b>.", "Auf <b>Speichern</b>klicken.", "missing space after </b>"},
		{"extra inside", "fr", "Click <b>Save</b> now", "Cliquez sur <b> Enregistrer </b> maintenant", "extra space after <b>, extra space before </b>"},
		{"space moved into the tag", "fr", "Click <b>Save</b> now", "Cliquez sur <b>Enregistrer </b>maintenant", "extra space before </b>"},
		{"extra before a full stop", "fr", "Click <b>Save</b>.", "Cliquez sur <b>Enregistrer</b> .", "extra space after </b>"},
		{"extra inside for Japanese", "ja", "Click <b>Save</b>", "<b> 保存</b>をクリック", "extra space after <b>"},
		{"numbered tags", "es", "Read <0>the docs</0> first", "Lee<0>la documentación</0> primero", "missing space before <0>"},
		{"self-closing tag", "es", "Press <icon/> to start", "Pulsa <icon/>para empezar", "missing space after <icon/>"},
		{"self-closing tag that touches both words", "es", "Press <icon/> to start", "Pulsa<icon/>para empezar", "missing space before <icon/>, missing space after <icon/>"},
		{"extra beside a self-closing tag", "es", "<icon/>Start", "<icon/> Empezar", "extra space after <icon/>"},
		{"another link address", "es", `See <a href="/en">docs</a> now`, `Ver<a href="/es">docs</a> ahora`, `missing space before <a href="/es">`},
		{"nested tags report a gap once", "es", "A <b><i>big</i></b> win", "Una<b><i>gran</i></b> victoria", "missing space before <b>"},
		{"placeholder beside a tag", "es", "Hi <b>{name}</b> {day}", "Hola <b>{name}</b>{day}", "missing space after </b>"},
		{"space inside the source tag dropped", "de", "<b>Note: </b>Save first", "<b>Hinweis:</b>Erst speichern", "missing space before </b>"},
		{"hidden tokens", "fr", "Click " + open + "Save" + closed + " now", "Cliquez sur" + open + "Enregistrer" + closed + " maintenant", "missing space before a tag"},
		{"extra beside a hidden token", "fr", "Click " + open + "Save" + closed + " now", "Cliquez sur " + open + " Enregistrer" + closed + " maintenant", "extra space after a tag"},
		{"plural forms", "pl", "{n, plural, one {<b>#</b> file} other {<b>#</b> files}}", "{n, plural, one {<b>#</b> plik} few {<b>#</b>pliki} many {<b>#</b> plików} other {<b>#</b> pliku}}", "missing space after </b>"},

		{"other word order", "de", "Click <b>Save</b>.", "Auf <b>Speichern</b> klicken.", same},
		{"tag moved to the start", "de", "Now <b>save</b> it", "<b>Speichern</b> Sie es", same},
		{"other punctuation", "fr", "Save <b>now</b> or later", "Enregistrez <b>maintenant</b>, ou plus tard", same},
		{"space moved out of the tag", "de", "<b>Note: </b>Save first", "<b>Hinweis:</b> Erst speichern", same},
		{"French punctuation", "fr", "Save <b>now</b>!", "Enregistrez <b>maintenant</b> !", same},
		{"French quotes", "fr", `Click "<b>Save</b>"`, "Cliquez sur «\u00a0<b>Enregistrer</b>\u00a0»", same},
		{"French punctuation in German", "de", "Save <b>now</b>!", "<b>Jetzt</b> !", "extra space after </b>"},
		{"elision", "it", "Open the <b>app</b>", "Apri l'<b>app</b>", same},
		{"compound with a hyphen", "de", "The <b>{name}</b> team", "Das <b>{name}</b>-Team", same},
		{"tag inside a word", "fr", "<b>W</b>ord", "<b>M</b>ot", same},
		{"tag inside a word of the source only", "fr", "un<b>believable</b>", "vraiment <b>incroyable</b>", same},
		{"possessive", "de", "<b>Slack</b>'s team", "<b>Slack</b>s Team", same},
		{"unit after a number", "de", "Up to <b>10</b>GB", "Bis zu <b>10</b> GB", same},
		{"Japanese target", "ja", "Click <b>Save</b> now", "今すぐ<b>保存</b>をクリック", same},
		{"Latin word in a Chinese target", "zh-CN", "Open <b>Slack</b> now", "现在打开<b>Slack</b>应用", same},
		{"Japanese source", "en", "<b>保存</b>をクリック", "Click <b>Save</b> to continue", same},
		{"Japanese source with a missing space", "en", "今すぐ<b>保存</b>", "Now<b>save</b>", "missing space before <b>"},
		{"Korean particle", "ko-KR", "<b>{name}</b> changed it", "<b>{name}</b>님이 변경했습니다", same},
		{"Korean particle after an empty pair", "ko-KR", "<user></user> changed it", "<user></user>님이 변경했습니다", same},
		{"Hungarian ending", "hu", "In the <b>File</b> menu", "A <b>Fájl</b>ban", same},
		{"Hebrew prefix", "he", "In <b>Slack</b> now", "ב<b>Slack</b> עכשיו", same},
		{"line breaks", "de", "One <br> two", "Eins<br>zwei", same},
		{"list items on their own lines", "de", "<ul><li>One</li>\n<li>Two</li></ul>", "<ul><li>Eins</li><li>Zwei</li></ul>", same},
		{"non-breaking space entity", "fr", "Up to <b>10</b> files", "Jusqu'à&nbsp;<b>10</b>&nbsp;fichiers", same},
		{"tag that the source does not have", "de", "Save <b>now</b>", "<i>Jetzt</i>speichern", same},
		{"not a tag", "de", "Mail <me@x.com> now", "Jetzt<me@x.com>schreiben", same},
		{"comparison signs", "de", "a < b and c > d", "a<b und c>d", same},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var got string
			for _, check := range ValidateSegment(Request{
				SourceText: tt.source, TargetText: tt.target, SourcePath: "en.json",
				TargetLocale: tt.locale, Modes: []string{QAModeTagSpaces},
			}) {
				if check.ID != "qa-tag-spaces" {
					continue
				}
				if check.Status != StatusWarn || check.Category != "qa" {
					t.Fatalf("check = %+v", check)
				}
				_, problems, _ := strings.Cut(check.Message, ": ")
				got = strings.TrimSuffix(problems, ".")
			}
			if got != tt.want {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestTagSpacesCheckNamesWrittenTagsOnly(t *testing.T) {
	const token = "\x1eHLOXPH_6F30_0\x1f"
	check, found := tagSpacesCheck(Request{
		SourceText: "Press " + token + " or <b>Save</b> now", TargetText: "Drücke" + token + "oder<b>Speichern</b> jetzt", TargetLocale: "de",
	})
	if !found || !slices.Equal(check.RelatedTokens, []string{"<b>"}) || strings.ContainsAny(check.Message, "\x1e\x1f") {
		t.Fatalf("check = %+v", check)
	}
}

func TestTagSpacesCheckIsOffWithoutItsMode(t *testing.T) {
	for _, check := range ValidateSegment(Request{SourceText: "A <b>b</b> c", TargetText: "A<b>b</b>c", TargetLocale: "de", Modes: []string{QAModeSameAsSource}}) {
		if check.ID == "qa-tag-spaces" {
			t.Fatal("the check ran")
		}
	}
}
