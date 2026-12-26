package main

import (
	"net/http"
)

// Translators work through tasks. A person whose workspace role is translator may change a
// translation only when an open task they own covers that string in that language: a task on a
// file covers every string of the file, a task on chosen strings covers those strings. They can
// still open and read the rest of a project they reach. Managers, reviewers, developers and
// admins keep project-wide edit.

// attachOutsideTask marks, for a translator, the queue's strings that no open task of theirs
// covers in the queue's language, so the editor shows them read-only before anyone types. Saves
// are refused for them all the same. A whole-file row (an image, video, Office or document file
// edited as one piece) is not a string: its id is the source file's, so it is left as it is.
func (api *editorCatAPI) attachOutsideTask(r *http.Request, actor editorCatActor, project editorCatProject, queue *editorCatQueueFile) error {
	if !actor.WritesOnlyThroughTasks() || !queue.CanEditTranslations || len(queue.Segments) == 0 {
		return nil
	}
	ids := make([]string, 0, len(queue.Segments))
	for _, segment := range queue.Segments {
		if id := canonicalEditorCatID(segment.ExternalStringID); isEditorCatStringSegment(segment) && isUUID36(id) {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	allowed, err := translatorTaskKeyIDs(r.Context(), api.Pool, actor, project.ID, queue.TargetLocale, ids)
	if err != nil {
		return err
	}
	for i, segment := range queue.Segments {
		if id := canonicalEditorCatID(segment.ExternalStringID); isEditorCatStringSegment(segment) && isUUID36(id) && !allowed[id] {
			outside := true
			queue.Segments[i].OutsideTask = &outside
		}
	}
	return nil
}

// isEditorCatStringSegment reports whether a queue segment is a translation key: plain text or a
// URL-backed image or video. Whole-file rows carry their file's kind instead.
func isEditorCatStringSegment(segment editorCatSegment) bool {
	if segment.ContentKind == nil {
		return true
	}
	switch *segment.ContentKind {
	case "", string(editorCatKindText), "image_url", "video_url":
		return true
	}
	return false
}
