package main

import (
	"encoding/json"
	"slices"
	"strings"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

// Who sees the people and projects behind a memory's entries (memories.provenance_visibility).
// Names of people and projects can be confidential, so they are left out here, on the server, and
// not only on the page. The web editor's matches keep the same rule in
// src/lib/translation/memory-match-provenance.ts. Keep them in step.
const (
	memoryProvenanceEveryone = "everyone"
	// memoryProvenanceWorkspace is everyone but people in a vendor team.
	memoryProvenanceWorkspace = "workspace"
	// memoryProvenanceManagers is the people who may change memories.
	memoryProvenanceManagers = "managers"
)

var memoryProvenanceVisibilities = []string{memoryProvenanceEveryone, memoryProvenanceWorkspace, memoryProvenanceManagers}

// seesMemoryProvenance applies a memory's setting to one reader. A value it does not know hides.
func seesMemoryProvenance(visibility string, managesMemories, vendor bool) bool {
	switch visibility {
	case memoryProvenanceEveryone:
		return true
	case memoryProvenanceWorkspace:
		return !vendor
	default:
		return managesMemories && !vendor
	}
}

// memoryProvenanceMetadataKeys are the metadata values that name a person, a project or a file.
var memoryProvenanceMetadataKeys = []string{
	"projectId", "sourcePath", "translationId", "storedFileId", "imageVariantId",
	memoryinterchange.MetadataExternalProject,
	memoryinterchange.METADATA_EXTERNAL_CREATED_BY_KEY, memoryinterchange.METADATA_EXTERNAL_UPDATED_BY_KEY,
}

// withoutProvenance is the entry without the people and the project it comes from.
func (e memoryEntryRecord) withoutProvenance() memoryEntryRecord {
	e.CreatedByUserID, e.ModifiedByUserID, e.ReviewedByUserID = nil, nil, nil
	var metadata map[string]json.RawMessage
	if json.Unmarshal(e.Metadata, &metadata) != nil {
		e.Metadata = json.RawMessage(`{}`)
		return e
	}
	for _, key := range memoryProvenanceMetadataKeys {
		delete(metadata, key)
	}
	e.Metadata = json.RawMessage(mustMemoryEventJSON(metadata))
	return e
}

// withoutMemoryEventActors is an entry's history without the people who made it.
func withoutMemoryEventActors(events []memoryEntryAuditEvent) []memoryEntryAuditEvent {
	for i := range events {
		events[i].ActorUserID, events[i].ActorDisplayName = nil, nil
	}
	return events
}

// refuseHiddenCreatorFilter stops a reader from finding out who made an entry with the filter.
func refuseHiddenCreatorFilter(m memoryRecord, filters memoryEntryListFilters) error {
	if m.hideProvenance && filters.CreatedByUserID != "" {
		return memoryFailure(403, "memory_provenance_hidden", "This memory doesn't show who made its entries")
	}
	return nil
}

// hiddenMemoryExportMetadata is the metadata option of an export for a reader who may not see the
// people and projects. An export without the option names people in TMX, so it gets the option.
func hiddenMemoryExportMetadata(format, raw string) string {
	if !memoryExportNamesProvenance(format, raw) {
		return raw
	}
	if strings.TrimSpace(raw) == "" {
		return "keys,context,dates"
	}
	fields := []string{}
	for field := range strings.SplitSeq(strings.ToLower(raw), ",") {
		if field = strings.TrimSpace(field); field != "project" && field != "author" {
			fields = append(fields, field)
		}
	}
	if len(fields) == 0 {
		return memoryinterchange.ExportMetadataNone
	}
	return strings.Join(fields, ",")
}

// memoryExportNamesProvenance says whether an export made with this metadata option can name a
// person or a project.
func memoryExportNamesProvenance(format, raw string) bool {
	if strings.TrimSpace(raw) == "" {
		return format == memoryinterchange.FormatTMX
	}
	return slices.ContainsFunc(strings.Split(strings.ToLower(raw), ","), func(field string) bool {
		field = strings.TrimSpace(field)
		return field == "project" || field == "author"
	})
}
