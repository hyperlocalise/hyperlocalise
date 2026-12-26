package main

import (
	"context"
	"slices"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/memoryinterchange"
)

// editorCatMemories are the native memories attached to a project in its priority order, with each
// one's settings at the same position.
type editorCatMemories struct {
	ids []string
	// penalties are what the project takes off the scores of each memory's matches.
	penalties []int32
	// draftPenalties are taken off a match from an entry that is not approved, on top.
	draftPenalties []int32
	// minScores are the lowest scores the editor suggests a match at, LowestBandScore or more.
	minScores []int32
}

// editorCatMemorySettings are one memory's settings in a project.
type editorCatMemorySettings struct {
	penalty, draftPenalty, minScore int
}

func (memories editorCatMemories) settings(memoryID string) editorCatMemorySettings {
	i := slices.Index(memories.ids, memoryID)
	if i < 0 {
		return editorCatMemorySettings{minScore: memoryinterchange.LowestBandScore}
	}
	return editorCatMemorySettings{
		penalty:      int(memories.penalties[i]),
		draftPenalty: int(memories.draftPenalties[i]),
		minScore:     int(memories.minScores[i]),
	}
}

// loadEditorCatMemories lists the native memories attached to a project, with their settings.
// Searches name them, so that PostgreSQL reads only their part of the word index and not that of
// every workspace.
func loadEditorCatMemories(ctx context.Context, db dictionaryPool, organizationID, projectID string) (editorCatMemories, error) {
	var memories editorCatMemories
	const order = ` order by pm.priority, pm.created_at, m.id), '{}')`
	err := db.QueryRow(ctx, `
        select coalesce(array_agg(m.id::text`+order+`,
            coalesce(array_agg(pm.match_penalty`+order+`,
            coalesce(array_agg(m.draft_penalty`+order+`,
            coalesce(array_agg(m.suggestion_min_score`+order+`
        from project_memories pm
        join memories m on m.id = pm.memory_id
        where pm.project_id = $2 and m.organization_id = $1 and m.source = 'native'`,
		organizationID, projectID).Scan(
		&memories.ids, &memories.penalties, &memories.draftPenalties, &memories.minScores)
	return memories, err
}
