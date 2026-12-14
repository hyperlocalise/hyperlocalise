package pluralrules

import (
	"os"
	"strings"
	"testing"
)

// The plural_category_used database function (web app migration
// plural_category_used) was written from testdata/plural-category-languages.txt. This
// fails when the CLDR data here moves, so the function is regenerated with it.
func TestPluralCategoryLanguagesMatchTheDatabaseFunction(t *testing.T) {
	raw, err := os.ReadFile("testdata/plural-category-languages.txt")
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		category, list, _ := strings.Cut(line, " ")
		listed := map[string]struct{}{}
		for _, language := range strings.Split(list, ",") {
			listed[language] = struct{}{}
			if _, ok := Categories(language, "plural")[category]; !ok {
				t.Errorf("%s no longer uses %s", language, category)
			}
		}
		for language := range languagesUsing(category) {
			if _, ok := listed[language]; !ok {
				t.Errorf("%s now uses %s", language, category)
			}
		}
	}
}

func languagesUsing(category string) map[string]struct{} {
	out := map[string]struct{}{}
	for _, language := range databaseLanguages {
		if _, ok := Categories(language, "plural")[category]; ok {
			out[language] = struct{}{}
		}
	}
	return out
}

// databaseLanguages are the languages the database function was generated over.
var databaseLanguages = strings.Fields(`aa ab af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu ast bem bez brx ceb chr ckb dsb fil fur gsw haw hsb jgo jmc kab kde kea ksh lag lkt mas mgo nah nqo nso pap prg sah saq seh ses sma smi smj smn sms shi teo tzm vun wae xog yue`)
