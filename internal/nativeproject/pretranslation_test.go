package nativeproject

import (
	"errors"
	"testing"
)

func TestDefaultPretranslationIsValid(t *testing.T) {
	if err := DefaultPretranslation().Validate(); err != nil {
		t.Fatalf("default pre-translation is invalid: %v", err)
	}
}

func TestPretranslationValidate(t *testing.T) {
	cases := []struct {
		name string
		in   Pretranslation
		ok   bool
	}{
		{"lowest threshold", Pretranslation{MemoryThreshold: 50, AIFill: true}, true},
		{"below lowest threshold", Pretranslation{MemoryThreshold: 49}, false},
		{"above exact", Pretranslation{MemoryThreshold: 101}, false},
		{"zero threshold", Pretranslation{}, false},
		{"lock with confirm", Pretranslation{MemoryThreshold: 100, ConfirmExactMatches: true, LockExactMatches: true}, true},
		{"lock without confirm", Pretranslation{MemoryThreshold: 100, LockExactMatches: true}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.in.Validate()
			if tc.ok && err != nil {
				t.Fatalf("want valid, got %v", err)
			}
			if !tc.ok && !errors.Is(err, ErrInvalidPretranslation) {
				t.Fatalf("want ErrInvalidPretranslation, got %v", err)
			}
		})
	}
}

func TestPretranslationPatchTurningConfirmOffUnlocks(t *testing.T) {
	off := false
	base := Pretranslation{MemoryThreshold: 90, ConfirmExactMatches: true, LockExactMatches: true, AIFill: true}
	got := PretranslationPatch{ConfirmExactMatches: &off}.ApplyTo(base)
	want := Pretranslation{MemoryThreshold: 90, AIFill: true}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	if err := got.Validate(); err != nil {
		t.Fatalf("patched settings invalid: %v", err)
	}
}

func TestPretranslationPatchSetsFields(t *testing.T) {
	threshold, on, off := 75, true, false
	got := PretranslationPatch{
		MemoryThreshold:     &threshold,
		ConfirmExactMatches: &on,
		LockExactMatches:    &on,
		AIFill:              &off,
		StrictTerminology:   &on,
		MemoryExamples:      &on,
	}.ApplyTo(DefaultPretranslation())
	want := Pretranslation{MemoryThreshold: 75, ConfirmExactMatches: true, LockExactMatches: true, StrictTerminology: true, MemoryExamples: true}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	if (PretranslationPatch{StrictTerminology: &off}).Empty() {
		t.Fatal("a patch that sets strict terminology is not empty")
	}
	if (PretranslationPatch{MemoryExamples: &off}).Empty() {
		t.Fatal("a patch that sets memory examples is not empty")
	}
	if (PretranslationPatch{}).Empty() != true {
		t.Fatal("empty patch should report empty")
	}
}
