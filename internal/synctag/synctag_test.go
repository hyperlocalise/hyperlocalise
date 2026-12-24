package synctag

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

type recorder struct{ args []any }

func (r *recorder) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	r.args = args
	return pgconn.CommandTag{}, nil
}

func TestTagRejectsInvalidActors(t *testing.T) {
	for _, tags := range []Tags{{}, {ActorKind: "robot"}, {ActorKind: User}} {
		if err := Tag(t.Context(), &recorder{}, tags); !errors.Is(err, ErrInvalidTags) {
			t.Fatalf("Tag(%+v) = %v, want ErrInvalidTags", tags, err)
		}
	}
}

func TestTagSetsEverySetting(t *testing.T) {
	r := &recorder{}
	tags := Tags{ActorKind: User, ActorUserID: "u1", OperationID: "op", Bulk: true}
	if err := Tag(t.Context(), r, tags); err != nil {
		t.Fatal(err)
	}
	want := []any{User, "u1", "op", "on"}
	for i, arg := range want {
		if r.args[i] != arg {
			t.Fatalf("arg %d = %v, want %v", i, r.args[i], arg)
		}
	}
	// A later call clears what an earlier one set.
	if err := Tag(t.Context(), r, UserOrSystem("")); err != nil {
		t.Fatal(err)
	}
	want = []any{System, "", "", ""}
	for i, arg := range want {
		if r.args[i] != arg {
			t.Fatalf("arg %d = %v, want %v", i, r.args[i], arg)
		}
	}
}
