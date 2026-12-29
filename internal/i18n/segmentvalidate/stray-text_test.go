package segmentvalidate

import "testing"

func TestStrayTextCheck(t *testing.T) {
	tests := []struct {
		name, locale, source, target string
		wantMessage                  string
	}{
		{"clean", "vi-VN", "Save your changes", "Lưu các thay đổi", ""},
		{"another writing system", "vi-VN", "Save your changes", "Lưu các 변경", "Target has Hangul characters, which neither the target language nor the source uses."},
		{"the source has it too", "vi-VN", "Type 변경 to continue", "Nhập 변경 để tiếp tục", ""},
		{"broken characters", "de-DE", "Save", "Speichern\U0004E7C2", "Target has stray symbols: broken characters, repeated symbols or brackets out of place."},
		{"control tokens", "ja-JP", "Enabled", "有効</final>", "Target has an AI model's notes or marks in it."},
		{"empty is another check's job", "vi-VN", "Save", "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var found Check
			for _, check := range ValidateSegment(Request{
				SourceText: tt.source, TargetText: tt.target, SourcePath: "messages.json",
				TargetLocale: tt.locale, Modes: []string{QAModeStrayText},
			}) {
				if check.ID == "qa-stray-text" {
					found = check
				}
			}
			if found.Message != tt.wantMessage {
				t.Fatalf("message = %q, want %q", found.Message, tt.wantMessage)
			}
			if tt.wantMessage != "" && (found.Status != StatusWarn) {
				t.Fatalf("check = %+v", found)
			}
		})
	}
}
