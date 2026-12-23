package cmd

import (
	"errors"
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/storage/smartling"
)

func useFakeSmartlingDiscoveryClient(t *testing.T, fake *fakeSmartlingDiscoveryClient) {
	t.Helper()
	t.Setenv("SMARTLING_USER_IDENTIFIER", "id")
	t.Setenv("SMARTLING_USER_SECRET", "secret")
	previous := newSmartlingDiscoveryClient
	newSmartlingDiscoveryClient = func(cfg smartling.Config) (smartlingDiscoveryClient, error) {
		if cfg.ProjectID != "123" || cfg.UserSecret != "secret" {
			t.Errorf("config = %+v", cfg)
		}
		return fake, nil
	}
	t.Cleanup(func() { newSmartlingDiscoveryClient = previous })
}

func TestSmartlingStatusAndStringsCommands(t *testing.T) {
	var inputs []any
	useFakeSmartlingDiscoveryClient(t, &fakeSmartlingDiscoveryClient{
		progress: []smartling.LocaleProgress{
			{LocaleID: "fr-FR", CompletedStrings: 4, TotalStrings: 4, CompletedWords: 8, TotalWords: 8, Percent: 100},
			{LocaleID: "de-DE", CompletedStrings: 1, TotalStrings: 4, CompletedWords: 2, TotalWords: 8, Percent: 25},
		},
		strings: []smartling.SourceString{{Hashcode: "h", Key: "home.title", Text: "Two\nlines"}},
		assert:  func(_ string, in any) { inputs = append(inputs, in) },
	})
	const french = "locale=fr-FR completed_strings=4 total_strings=4 completed_words=8 total_words=8 percent=100\n"
	const german = "locale=de-DE completed_strings=1 total_strings=4 completed_words=2 total_words=8 percent=25\n"
	runTMSCases(t, []string{"--project-id", "123"}, []tmsCommandCase{
		{name: "status", args: []string{"smartling", "status", "--uri-mask", "locales/"}, want: french + german},
		{name: "gate fails", args: []string{"smartling", "status", "--fail-if-incomplete"}, want: french + german, wantErr: "translations are not complete"},
		{name: "gate passes", args: []string{"smartling", "status", "--fail-if-incomplete", "-l", "fr-FR"}, want: french},
		{name: "unknown locale", args: []string{"smartling", "status", "-l", "es"}, wantErr: `no progress for locale "es"`},
		{name: "strings list", args: []string{"smartling", "strings", "list", "--file-uri", "en.json"}, want: "hashcode=h key=home.title text=\"Two\\nlines\"\n"},
		{name: "strings list without file", args: []string{"smartling", "strings", "list"}, wantErr: `"file-uri" not set`},
	})
	if inputs[0] != (smartling.ProjectStatusInput{ProjectID: "123", URIMask: "locales/"}) {
		t.Errorf("status input = %+v", inputs[0])
	}
	if got := inputs[len(inputs)-1]; got != (smartling.SourceStringListInput{ProjectID: "123", FileURI: "en.json"}) {
		t.Errorf("strings input = %+v", got)
	}
}

func TestSmartlingStatusAndStringsErrors(t *testing.T) {
	useFakeSmartlingDiscoveryClient(t, &fakeSmartlingDiscoveryClient{err: errors.New("boom")})
	runTMSCases(t, []string{"--project-id", "123"}, []tmsCommandCase{
		{name: "status", args: []string{"smartling", "status"}, wantErr: "smartling status: boom"},
		{name: "strings", args: []string{"smartling", "strings", "list", "--file-uri", "a"}, wantErr: "smartling strings list: boom"},
	})
	runTMSCases(t, []string{"--project-id", " "}, []tmsCommandCase{
		{name: "blank project", args: []string{"smartling", "status"}, wantErr: "--project-id is required"},
	})
	t.Setenv("SMARTLING_USER_SECRET", "")
	if _, err := runTMSCommand(t, "smartling", "status", "--project-id", "123"); err == nil {
		t.Error("expected a credential error")
	}
}
