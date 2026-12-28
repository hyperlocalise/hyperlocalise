package nativeproject

import "errors"

const (
	// MinPretranslationMemoryThreshold is the lowest memory match score a project may reuse.
	// Reports' lowest match band starts here too.
	MinPretranslationMemoryThreshold = 50
	// MaxPretranslationMemoryThreshold reuses exact matches only, and is the default.
	MaxPretranslationMemoryThreshold = 100
)

// ErrInvalidPretranslation means pre-translation settings are out of range or contradict
// each other.
var ErrInvalidPretranslation = errors.New("invalid pre-translation settings")

// Pretranslation is how a project's translation jobs fill strings before the model runs. It
// mirrors PretranslationPolicy in apps/hyperlocalise-web/src/lib/projects/pretranslation-policy.ts.
type Pretranslation struct {
	// MemoryThreshold is the lowest memory match score reused, 50 to 100.
	MemoryThreshold int `json:"memoryThreshold"`
	// ConfirmExactMatches saves exact (100%) memory matches as approved.
	ConfirmExactMatches bool `json:"confirmExactMatches"`
	// LockExactMatches also locks those confirmed matches, so they skip post-editing.
	LockExactMatches bool `json:"lockExactMatches"`
	// AIFill has the model translate the strings the memory did not fill. Off, they stay empty
	// for people.
	AIFill bool `json:"aiFill"`
	// StrictTerminology leaves a string untranslated for people when the model's answer still
	// breaks a glossary term after its retry. Off, such an answer is saved for review.
	StrictTerminology bool `json:"strictTerminology"`
	// MemoryExamples shows the model approved translations of similar strings from the project's
	// memories while it translates.
	MemoryExamples bool `json:"memoryExamples"`
}

// DefaultPretranslation is how jobs behaved before the settings existed: exact memory matches
// for review, and the model for the rest.
func DefaultPretranslation() Pretranslation {
	return Pretranslation{MemoryThreshold: MaxPretranslationMemoryThreshold, AIFill: true}
}

// Validate reports whether the settings are in range. Locking needs confirmation, since only
// confirmed matches are locked.
func (p Pretranslation) Validate() error {
	if p.MemoryThreshold < MinPretranslationMemoryThreshold || p.MemoryThreshold > MaxPretranslationMemoryThreshold {
		return ErrInvalidPretranslation
	}
	if p.LockExactMatches && !p.ConfirmExactMatches {
		return ErrInvalidPretranslation
	}
	return nil
}

// PretranslationPatch sets the fields that are not nil.
type PretranslationPatch struct {
	MemoryThreshold     *int  `json:"memoryThreshold"`
	ConfirmExactMatches *bool `json:"confirmExactMatches"`
	LockExactMatches    *bool `json:"lockExactMatches"`
	AIFill              *bool `json:"aiFill"`
	StrictTerminology   *bool `json:"strictTerminology"`
	MemoryExamples      *bool `json:"memoryExamples"`
}

// Empty reports whether the patch sets no field.
func (p PretranslationPatch) Empty() bool {
	return p.MemoryThreshold == nil && p.ConfirmExactMatches == nil && p.LockExactMatches == nil &&
		p.AIFill == nil && p.StrictTerminology == nil && p.MemoryExamples == nil
}

// ApplyTo returns base with the patch's fields set. Turning confirmation off also turns
// locking off unless the patch sets locking itself.
func (p PretranslationPatch) ApplyTo(base Pretranslation) Pretranslation {
	out := base
	if p.MemoryThreshold != nil {
		out.MemoryThreshold = *p.MemoryThreshold
	}
	if p.ConfirmExactMatches != nil {
		out.ConfirmExactMatches = *p.ConfirmExactMatches
		if !out.ConfirmExactMatches && p.LockExactMatches == nil {
			out.LockExactMatches = false
		}
	}
	if p.LockExactMatches != nil {
		out.LockExactMatches = *p.LockExactMatches
	}
	if p.AIFill != nil {
		out.AIFill = *p.AIFill
	}
	if p.StrictTerminology != nil {
		out.StrictTerminology = *p.StrictTerminology
	}
	if p.MemoryExamples != nil {
		out.MemoryExamples = *p.MemoryExamples
	}
	return out
}
