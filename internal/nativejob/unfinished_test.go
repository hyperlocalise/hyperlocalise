package nativejob

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestUnfinishedLocales(t *testing.T) {
	retry := "job_retry"
	for name, tc := range map[string]struct {
		payload string
		locales []string
		retry   *string
	}{
		"file job with a retry": {`{"outputFiles":[],"failedLocales":["sv-SE","de-DE"],"followUpJobId":"job_retry"}`, []string{"sv-SE", "de-DE"}, &retry},
		"file job, no retry":    {`{"code":"timeout","failedLocales":["sv-SE"]}`, []string{"sv-SE"}, nil},
		"every language done":   {`{"outputFiles":[]}`, []string{}, nil},
		"bad entries":           {`{"failedLocales":["fr"," ",1,null,"fr"],"followUpJobId":" "}`, []string{"fr"}, nil},
		"wrong types":           {`{"failedLocales":"fr","followUpJobId":3}`, []string{}, nil},
		"key job": {
			`{"kind":"key_translation_result","translated":{"fr":2},"failed":{"sv":1,"fr":0},"stale":{"de":1,"sv":1}}`,
			[]string{"de", "sv"},
			nil,
		},
		"key job, all done":         {`{"kind":"key_translation_result","translated":{"fr":2},"failed":{}}`, []string{}, nil},
		"counts of another outcome": {`{"failed":{"fr":1}}`, []string{}, nil},
		"null":                      {`null`, []string{}, nil},
		"list":                      {`[]`, []string{}, nil},
		"no outcome":                {``, []string{}, nil},
	} {
		t.Run(name, func(t *testing.T) {
			locales, followUp := UnfinishedLocales([]byte(tc.payload))
			require.Equal(t, tc.locales, locales)
			require.Equal(t, tc.retry, followUp)
		})
	}
}

func TestIncompleteFiles(t *testing.T) {
	file := IncompleteFile{FileID: "f", Locale: "de-DE", Filename: "a.json", FailedCount: 1, TotalCount: 20}
	valid := `{"fileId":"f","locale":"de-DE","filename":"a.json","failedCount":1,"totalCount":20}`
	for name, tc := range map[string]struct {
		payload string
		want    []IncompleteFile
	}{
		"one file":    {`{"incompleteFiles":[` + valid + `]}`, []IncompleteFile{file}},
		"bad entries": {`{"incompleteFiles":[null,3,{"fileId":" ","locale":"fr","filename":"b"},` + valid + `]}`, []IncompleteFile{file}},
		"wrong type":  {`{"incompleteFiles":"f"}`, []IncompleteFile{}},
		"none":        {`{"outputFiles":[]}`, []IncompleteFile{}},
		"no outcome":  {``, []IncompleteFile{}},
	} {
		t.Run(name, func(t *testing.T) {
			require.Equal(t, tc.want, IncompleteFiles([]byte(tc.payload)))
		})
	}
}
