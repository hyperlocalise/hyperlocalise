package editor_export

import "time"

// Row is one CAT filtered-export segment.
type Row struct {
	Key          string `json:"key"`
	SourceText   string `json:"sourceText"`
	TargetText   string `json:"targetText"`
	SourceLocale string `json:"sourceLocale"`
	TargetLocale string `json:"targetLocale"`
	SourcePath   string `json:"sourcePath,omitempty"`
	// Origin says whether a machine, the translation memory or a person wrote TargetText
	// ("machine", "machine_post_edited", "memory", "human", "unknown"). XLIFF marks machine and
	// memory text; other formats ignore it.
	Origin string `json:"origin,omitempty"`
	// InlineTags maps each inline-tag placeholder name (the \x1eHL…PH_…\x1f marker without its
	// delimiters) to the tag it stands for, such as <a href="/terms">. Exports show these tags;
	// a placeholder missing here is shown by its name.
	InlineTags map[string]string `json:"inlineTags,omitempty"`
	// TMX carries translation-memory metadata written as TMX attributes and props. Only the TMX
	// writer reads it; CAT exports leave it nil.
	TMX *TMXUnitMetadata `json:"-"`
}

// TMXUnitMetadata is the per-unit metadata a TMX 1.4 <tu> can carry.
type TMXUnitMetadata struct {
	CreatedAt time.Time
	ChangedAt time.Time
	// CreatedBy and ChangedBy are written as creationid and changeid.
	CreatedBy string
	ChangedBy string
	// Context is written as an x-context prop.
	Context string
	// ReviewStatus is written as an x-review-status prop when set.
	ReviewStatus string
	// StringKey is written as an x-string-key prop when set.
	StringKey string
	// Project is written as an x-project prop when set.
	Project string
}
