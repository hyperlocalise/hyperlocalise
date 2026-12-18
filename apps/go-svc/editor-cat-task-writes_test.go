package main

import (
	"context"
	"errors"
	"testing"
)

func TestWritesOnlyThroughTasksIsForTranslators(t *testing.T) {
	for role, want := range map[string]bool{
		"translator":           true,
		"reviewer":             false,
		"developer":            false,
		"localization_manager": false,
		"admin":                false,
	} {
		if got := (editorCatActor{role: role}).writesOnlyThroughTasks(); got != want {
			t.Errorf("%s: writesOnlyThroughTasks() = %v, want %v", role, got, want)
		}
	}
}

func TestTranslatorTaskKeysLeaveOtherRolesAlone(t *testing.T) {
	// No database: a role whose writes are not held to tasks never asks.
	actor := editorCatActor{role: "reviewer", organizationID: "org", userID: "user"}
	keys := []string{"5b8f8c35-6a40-4d0f-9e43-0f5c1c4c2c11", "a6c7b1a2-2f6b-4a67-a9c3-8d1b6d2e4f00"}
	if err := requireTranslatorTaskKeys(context.Background(), nil, actor, "project", "fr-FR", keys); err != nil {
		t.Fatalf("requireTranslatorTaskKeys: %v", err)
	}
	kept, err := holdTranslatorSaveToTasks(context.Background(), nil, actor, "project", "fr-FR", keys[0], keys)
	if err != nil {
		t.Fatalf("holdTranslatorSaveToTasks: %v", err)
	}
	if len(kept) != len(keys) {
		t.Fatalf("kept %v, want every key", kept)
	}
}

func TestTranslatorTaskKeysRefuseKeysThatAreNotStrings(t *testing.T) {
	// A file-backed segment id is no string of a task: nothing to ask, and it is refused.
	actor := editorCatActor{role: "translator", organizationID: "org", userID: "user"}
	err := requireTranslatorTaskKeys(context.Background(), nil, actor, "project", "fr-FR", []string{"image:app.png"})
	var failure *editorCatError
	if !errors.As(err, &failure) || failure.status != 403 || failure.code != "outside_assigned_task" {
		t.Fatalf("err = %v, want 403 outside_assigned_task", err)
	}
}
