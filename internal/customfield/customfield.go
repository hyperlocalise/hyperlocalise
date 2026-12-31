// Package customfield stores the fields a workspace defines for its projects and jobs, and each
// project's and job's values for them (values.go). A field has a type, and select fields offer a
// fixed list of options. The app and the public API both go through this package.
package customfield

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/nativeproject"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	MaxKeyLength         = 64
	MaxNameLength        = 200
	MaxDescriptionLength = 2_000
	MaxOptionLength      = 200
	MaxOptions           = 500
	// MaxFields caps the fields a workspace defines.
	MaxFields      = 200
	MaxTextLength  = 10_000
	MaxURLLength   = 2_048
	MaxValuesWrite = 100
)

// Field types.
const (
	TypeText         = "text"
	TypeNumber       = "number"
	TypeDate         = "date"
	TypeURL          = "url"
	TypeCheckbox     = "checkbox"
	TypeSingleSelect = "single_select"
	TypeMultiSelect  = "multi_select"
)

// Where a field is used.
const (
	UsedOnProject = "project"
	UsedOnJob     = "job"
)

var usedOnPlaces = []string{UsedOnProject, UsedOnJob}

// Types lists every field type.
var Types = []string{TypeText, TypeNumber, TypeDate, TypeURL, TypeCheckbox, TypeSingleSelect, TypeMultiSelect}

var (
	ErrNotFound     = errors.New("custom field not found")
	ErrKeyTaken     = errors.New("a custom field with this key already exists")
	ErrLimitReached = errors.New("the workspace has reached its custom field limit")
	keyPattern      = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)
)

// ValidationError names the field that failed validation.
type ValidationError struct {
	Field   string
	Message string
}

func (e ValidationError) Error() string { return e.Field + ": " + e.Message }

func invalid(field, message string) error { return ValidationError{Field: field, Message: message} }

// DB is a pool or transaction.
type DB = nativeproject.DB

// Option is one choice of a select field.
type Option struct {
	ID    string `json:"id"`
	Value string `json:"value"`
}

// Field is a stored custom field. Options is empty for fields that are not selects.
type Field struct {
	ID          string `json:"id"`
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Type        string `json:"type"`
	// UsedOn is where the field is used: UsedOnProject, UsedOnJob or both.
	UsedOn []string `json:"usedOn"`
	// Required makes the app's forms ask for a value. A write through this package is never
	// refused because one is missing.
	Required  bool      `json:"required"`
	Options   []Option  `json:"options"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// IsSelect reports whether the field offers options.
func (f Field) IsSelect() bool { return isSelect(f.Type) }

func (f Field) usedOn(target Target) bool { return slices.Contains(f.UsedOn, target.usedOn) }

func isSelect(fieldType string) bool {
	return fieldType == TypeSingleSelect || fieldType == TypeMultiSelect
}

// OptionInput is an option in a create or update request. An ID keeps (and may rename) an
// existing option; no ID adds one.
type OptionInput struct {
	ID    *string `json:"id"`
	Value string  `json:"value"`
}

// CreateInput is a new field.
type CreateInput struct {
	Key         string        `json:"key"`
	Name        string        `json:"name"`
	Description string        `json:"description"`
	Type        string        `json:"type"`
	Options     []OptionInput `json:"options"`
	// UsedOn is projects only when left out, as every field was before jobs had fields.
	UsedOn   []string `json:"usedOn"`
	Required bool     `json:"required"`
}

// UpdateInput changes a field. Options, when set, is the field's whole option list: options it
// leaves out are removed, and so are values that chose them. A field no longer used on projects
// or jobs keeps its values there, hidden until it is used there again. The type and key are fixed.
type UpdateInput struct {
	Name        *string        `json:"name"`
	Description *string        `json:"description"`
	Options     *[]OptionInput `json:"options"`
	UsedOn      *[]string      `json:"usedOn"`
	Required    *bool          `json:"required"`
}

// Empty reports whether the update changes nothing.
func (u UpdateInput) Empty() bool {
	return u.Name == nil && u.Description == nil && u.Options == nil && u.UsedOn == nil && u.Required == nil
}

// normalizeUsedOn returns the places in a fixed order, and refuses none or an unknown one.
func normalizeUsedOn(places []string) ([]string, error) {
	for _, place := range places {
		if !slices.Contains(usedOnPlaces, place) {
			return nil, invalid("usedOn", "must be "+strings.Join(usedOnPlaces, ", ")+" or both")
		}
	}
	out := slices.DeleteFunc(slices.Clone(usedOnPlaces), func(place string) bool { return !slices.Contains(places, place) })
	if len(out) == 0 {
		return nil, invalid("usedOn", "a field is used on projects, jobs or both")
	}
	return out, nil
}

func validName(field, value string, maxLength int, required bool) (string, error) {
	trimmed := strings.TrimSpace(value)
	if required && trimmed == "" {
		return "", invalid(field, "is required")
	}
	if utf8.RuneCountInString(trimmed) > maxLength {
		return "", invalid(field, fmt.Sprintf("must be at most %d characters", maxLength))
	}
	return trimmed, nil
}

// normalizeOptions trims option values and rejects empty, duplicate (ignoring case) or
// oversized ones.
func normalizeOptions(fieldType string, options []OptionInput) ([]OptionInput, error) {
	if !isSelect(fieldType) {
		if len(options) > 0 {
			return nil, invalid("options", "only select fields have options")
		}
		return nil, nil
	}
	if len(options) == 0 {
		return nil, invalid("options", "a select field needs at least one option")
	}
	if len(options) > MaxOptions {
		return nil, invalid("options", fmt.Sprintf("a field has at most %d options", MaxOptions))
	}
	seenValues := map[string]struct{}{}
	seenIDs := map[string]struct{}{}
	out := make([]OptionInput, 0, len(options))
	for _, option := range options {
		value, err := validName("options.value", option.Value, MaxOptionLength, true)
		if err != nil {
			return nil, err
		}
		folded := strings.ToLower(value)
		if _, dup := seenValues[folded]; dup {
			return nil, invalid("options.value", "option values must be unique")
		}
		seenValues[folded] = struct{}{}
		if option.ID != nil {
			id := strings.TrimSpace(*option.ID)
			if _, err := uuid.Parse(id); err != nil {
				return nil, invalid("options.id", "must be an option ID of this field")
			}
			if _, dup := seenIDs[id]; dup {
				return nil, invalid("options.id", "option IDs must be unique")
			}
			seenIDs[id] = struct{}{}
			option.ID = &id
		}
		option.Value = value
		out = append(out, option)
	}
	return out, nil
}

// NormalizeCreate validates a new field.
func NormalizeCreate(in CreateInput) (CreateInput, error) {
	in.Key = strings.TrimSpace(in.Key)
	if in.Key == "" || len(in.Key) > MaxKeyLength || !keyPattern.MatchString(in.Key) {
		return in, invalid("key", fmt.Sprintf("must start with a lowercase letter and use only lowercase letters, digits and underscores, at most %d characters", MaxKeyLength))
	}
	var err error
	if in.Name, err = validName("name", in.Name, MaxNameLength, true); err != nil {
		return in, err
	}
	if in.Description, err = validName("description", in.Description, MaxDescriptionLength, false); err != nil {
		return in, err
	}
	known := false
	for _, t := range Types {
		known = known || t == in.Type
	}
	if !known {
		return in, invalid("type", "must be one of "+strings.Join(Types, ", "))
	}
	for _, option := range in.Options {
		if option.ID != nil {
			return in, invalid("options.id", "new fields take option values only")
		}
	}
	if in.UsedOn == nil {
		in.UsedOn = []string{UsedOnProject}
	}
	if in.UsedOn, err = normalizeUsedOn(in.UsedOn); err != nil {
		return in, err
	}
	in.Options, err = normalizeOptions(in.Type, in.Options)
	return in, err
}

const fieldColumns = `f.id::text, f.key, f.name, f.description, f.type,
	array_remove(array[case when f.used_on_projects then 'project' end, case when f.used_on_jobs then 'job' end], null),
	f.required, f.created_at, f.updated_at`

// fieldOrder is how fields are listed everywhere (aliased f).
const fieldOrder = `f.position, lower(f.name), f.key`

func scanField(row pgx.Row) (Field, error) {
	var f Field
	err := row.Scan(&f.ID, &f.Key, &f.Name, &f.Description, &f.Type, &f.UsedOn, &f.Required, &f.CreatedAt, &f.UpdatedAt)
	f.Options = []Option{}
	return f, err
}

// loadOptions fills each field's options in display order.
func loadOptions(ctx context.Context, db DB, fields []Field) error {
	ids := make([]string, 0, len(fields))
	index := make(map[string]int, len(fields))
	for i, f := range fields {
		if f.IsSelect() {
			ids = append(ids, f.ID)
			index[f.ID] = i
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := db.Query(ctx, `select field_id::text, id::text, value from custom_field_options
		where field_id = any($1::uuid[]) order by field_id, position, value`, ids)
	if err != nil {
		return fmt.Errorf("list custom field options: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var fieldID string
		var option Option
		if err := rows.Scan(&fieldID, &option.ID, &option.Value); err != nil {
			return fmt.Errorf("scan custom field option: %w", err)
		}
		i := index[fieldID]
		fields[i].Options = append(fields[i].Options, option)
	}
	return rows.Err()
}

// List returns the workspace's fields in their order.
func List(ctx context.Context, db DB, organizationID string) ([]Field, error) {
	rows, err := db.Query(ctx, `select `+fieldColumns+` from custom_fields f
		where f.organization_id = $1 order by `+fieldOrder+` limit $2`, organizationID, MaxFields)
	if err != nil {
		return nil, fmt.Errorf("list custom fields: %w", err)
	}
	fields, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Field, error) { return scanField(row) })
	if err != nil {
		return nil, fmt.Errorf("scan custom fields: %w", err)
	}
	return fields, loadOptions(ctx, db, fields)
}

// Get returns one field by ID or key.
func Get(ctx context.Context, db DB, organizationID, idOrKey string) (Field, error) {
	return get(ctx, db, organizationID, idOrKey, "")
}

func get(ctx context.Context, db DB, organizationID, idOrKey, lock string) (Field, error) {
	column := "f.key"
	if _, err := uuid.Parse(idOrKey); err == nil {
		column = "f.id::text"
	}
	f, err := scanField(db.QueryRow(ctx, `select `+fieldColumns+` from custom_fields f
		where f.organization_id = $1 and `+column+` = $2`+lock, organizationID, idOrKey))
	if errors.Is(err, pgx.ErrNoRows) {
		return Field{}, ErrNotFound
	}
	if err != nil {
		return Field{}, fmt.Errorf("get custom field: %w", err)
	}
	fields := []Field{f}
	if err := loadOptions(ctx, db, fields); err != nil {
		return Field{}, err
	}
	return fields[0], nil
}

// lockFields makes creating and ordering a workspace's fields wait for each other.
func lockFields(ctx context.Context, tx DB, organizationID string) error {
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`, "custom_fields:"+organizationID); err != nil {
		return fmt.Errorf("lock custom fields: %w", err)
	}
	return nil
}

// keyFromName makes a key of a field's name: "PO number" is po_number. A name without Latin
// letters gives "field".
func keyFromName(name string) string {
	var key strings.Builder
	for _, r := range strings.ToLower(name) {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9' && key.Len() > 0:
			key.WriteRune(r)
		case key.Len() > 0 && !strings.HasSuffix(key.String(), "_"):
			key.WriteByte('_')
		}
		// Leave room for a number that tells it from a key already taken.
		if key.Len() >= MaxKeyLength-4 {
			break
		}
	}
	if trimmed := strings.TrimRight(key.String(), "_"); trimmed != "" {
		return trimmed
	}
	return "field"
}

// CreateNamed is Create for people, who give a field a name and never see its key: the key comes
// from the name, with a number after it when another field has it.
func CreateNamed(ctx context.Context, tx DB, organizationID, userID string, in CreateInput) (Field, error) {
	if err := lockFields(ctx, tx, organizationID); err != nil {
		return Field{}, err
	}
	base := keyFromName(in.Name)
	if err := tx.QueryRow(ctx, `select k.key from (
			select $2::text as key, 1 as n
			union all select $2::text || '_' || n, n from generate_series(2, $3::int) n
		) k where not exists (select 1 from custom_fields f where f.organization_id = $1 and f.key = k.key)
		order by k.n limit 1`, organizationID, base, MaxFields+1).Scan(&in.Key); err != nil {
		return Field{}, fmt.Errorf("find free custom field key: %w", err)
	}
	return Create(ctx, tx, organizationID, userID, in)
}

// Create stores a new field after the others. Run it in a transaction: the workspace limit is
// checked under a lock.
func Create(ctx context.Context, tx DB, organizationID, userID string, in CreateInput) (Field, error) {
	in, err := NormalizeCreate(in)
	if err != nil {
		return Field{}, err
	}
	if err := lockFields(ctx, tx, organizationID); err != nil {
		return Field{}, err
	}
	var count int
	if err := tx.QueryRow(ctx, `select count(*)::int from custom_fields where organization_id = $1`, organizationID).Scan(&count); err != nil {
		return Field{}, fmt.Errorf("count custom fields: %w", err)
	}
	if count >= MaxFields {
		return Field{}, ErrLimitReached
	}
	var id string
	err = tx.QueryRow(ctx, `insert into custom_fields
			(organization_id, key, name, description, type, created_by_user_id, updated_by_user_id,
				used_on_projects, used_on_jobs, required, position)
		values ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9,
			(select coalesce(max(position), 0) + 1 from custom_fields where organization_id = $1))
		returning id::text`,
		organizationID, in.Key, in.Name, in.Description, in.Type, userID,
		slices.Contains(in.UsedOn, UsedOnProject), slices.Contains(in.UsedOn, UsedOnJob), in.Required).Scan(&id)
	if isUniqueViolation(err) {
		return Field{}, ErrKeyTaken
	}
	if err != nil {
		return Field{}, fmt.Errorf("insert custom field: %w", err)
	}
	for i, option := range in.Options {
		if _, err := tx.Exec(ctx, `insert into custom_field_options (field_id, value, position) values ($1, $2, $3)`,
			id, option.Value, i); err != nil {
			return Field{}, fmt.Errorf("insert custom field option: %w", err)
		}
	}
	return Get(ctx, tx, organizationID, id)
}

// Update changes what the input sets of a field. Run it in a transaction.
func Update(ctx context.Context, tx DB, organizationID, userID, idOrKey string, in UpdateInput) (Field, error) {
	field, err := get(ctx, tx, organizationID, idOrKey, " for update")
	if err != nil {
		return Field{}, err
	}
	name, description := field.Name, field.Description
	if in.Name != nil {
		if name, err = validName("name", *in.Name, MaxNameLength, true); err != nil {
			return Field{}, err
		}
	}
	if in.Description != nil {
		if description, err = validName("description", *in.Description, MaxDescriptionLength, false); err != nil {
			return Field{}, err
		}
	}
	usedOn, required := field.UsedOn, field.Required
	if in.UsedOn != nil {
		if usedOn, err = normalizeUsedOn(*in.UsedOn); err != nil {
			return Field{}, err
		}
	}
	if in.Required != nil {
		required = *in.Required
	}
	if in.Options != nil {
		options, err := normalizeOptions(field.Type, *in.Options)
		if err != nil {
			return Field{}, err
		}
		if err := replaceOptions(ctx, tx, field, options); err != nil {
			return Field{}, err
		}
	}
	if _, err := tx.Exec(ctx, `update custom_fields set name = $1, description = $2, updated_by_user_id = $3,
		used_on_projects = $5, used_on_jobs = $6, required = $7, updated_at = now() where id = $4`,
		name, description, userID, field.ID,
		slices.Contains(usedOn, UsedOnProject), slices.Contains(usedOn, UsedOnJob), required); err != nil {
		return Field{}, fmt.Errorf("update custom field: %w", err)
	}
	return Get(ctx, tx, organizationID, field.ID)
}

// AddOption adds one option at the end of a select field, or returns the one that already has the
// value. Run it in a transaction. Unlike an Update with the whole list, two people adding options
// at once keep both.
func AddOption(ctx context.Context, tx DB, organizationID, idOrKey, value string) (Option, error) {
	field, err := get(ctx, tx, organizationID, idOrKey, " for update")
	if err != nil {
		return Option{}, err
	}
	if value, err = validName("value", value, MaxOptionLength, true); err != nil {
		return Option{}, err
	}
	for _, option := range field.Options {
		if strings.EqualFold(option.Value, value) {
			return option, nil
		}
	}
	if !field.IsSelect() {
		return Option{}, invalid("options", "only select fields have options")
	}
	if len(field.Options) >= MaxOptions {
		return Option{}, invalid("options", fmt.Sprintf("a field has at most %d options", MaxOptions))
	}
	option := Option{Value: value}
	if err := tx.QueryRow(ctx, `insert into custom_field_options (field_id, value, position)
		values ($1, $2, (select coalesce(max(position), -1) + 1 from custom_field_options where field_id = $1))
		returning id::text`, field.ID, value).Scan(&option.ID); err != nil {
		return Option{}, fmt.Errorf("add custom field option: %w", err)
	}
	return option, nil
}

// Reorder lists the workspace's fields in the order of ids. Fields it leaves out, such as one
// somebody else just added, come after them as they were. Run it in a transaction.
func Reorder(ctx context.Context, tx DB, organizationID string, ids []string) error {
	if len(ids) == 0 || len(ids) > MaxFields {
		return invalid("fieldIds", fmt.Sprintf("name 1 to %d fields", MaxFields))
	}
	if err := lockFields(ctx, tx, organizationID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `update custom_fields c set position = o.position from (
			select f.id, row_number() over (order by array_position($2::text[], f.id::text) nulls last, `+fieldOrder+`) as position
			from custom_fields f where f.organization_id = $1
		) o where c.id = o.id and c.position <> o.position`, organizationID, ids); err != nil {
		return fmt.Errorf("order custom fields: %w", err)
	}
	return nil
}

// replaceOptions makes options the field's whole option list, and drops removed options from
// project and job values.
func replaceOptions(ctx context.Context, tx DB, field Field, options []OptionInput) error {
	existing := map[string]struct{}{}
	for _, option := range field.Options {
		existing[option.ID] = struct{}{}
	}
	kept := []string{}
	for _, option := range options {
		if option.ID == nil {
			continue
		}
		if _, ok := existing[*option.ID]; !ok {
			return invalid("options.id", "must be an option ID of this field")
		}
		kept = append(kept, *option.ID)
	}
	removed := []string{}
	keptSet := map[string]struct{}{}
	for _, id := range kept {
		keptSet[id] = struct{}{}
	}
	for _, option := range field.Options {
		if _, ok := keptSet[option.ID]; !ok {
			removed = append(removed, option.ID)
		}
	}
	if len(removed) > 0 {
		if _, err := tx.Exec(ctx, `delete from custom_field_options where field_id = $1 and id = any($2::uuid[])`,
			field.ID, removed); err != nil {
			return fmt.Errorf("delete custom field options: %w", err)
		}
		if err := dropOptionsFromValues(ctx, tx, field, removed); err != nil {
			return err
		}
	}
	// Park kept values on their IDs first so options can swap values without a unique clash.
	if len(kept) > 0 {
		if _, err := tx.Exec(ctx, `update custom_field_options set value = id::text where field_id = $1 and id = any($2::uuid[])`,
			field.ID, kept); err != nil {
			return fmt.Errorf("park custom field options: %w", err)
		}
	}
	for i, option := range options {
		if option.ID != nil {
			if _, err := tx.Exec(ctx, `update custom_field_options set value = $1, position = $2 where field_id = $3 and id = $4`,
				option.Value, i, field.ID, *option.ID); err != nil {
				return fmt.Errorf("update custom field option: %w", err)
			}
			continue
		}
		if _, err := tx.Exec(ctx, `insert into custom_field_options (field_id, value, position) values ($1, $2, $3)`,
			field.ID, option.Value, i); err != nil {
			return fmt.Errorf("insert custom field option: %w", err)
		}
	}
	return nil
}

// Delete removes a field and every project's and job's value for it.
func Delete(ctx context.Context, db DB, organizationID, idOrKey string) error {
	column := "key"
	if _, err := uuid.Parse(idOrKey); err == nil {
		column = "id::text"
	}
	tag, err := db.Exec(ctx, `delete from custom_fields where organization_id = $1 and `+column+` = $2`, organizationID, idOrKey)
	if err != nil {
		return fmt.Errorf("delete custom field: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
