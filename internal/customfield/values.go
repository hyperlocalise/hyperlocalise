package customfield

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// Target is what values are set on: Projects or Jobs.
type Target struct {
	// table holds the values and column names the project or job they are for.
	table, column string
	usedOn        string
}

var (
	Projects = Target{table: "project_custom_field_values", column: "project_id", usedOn: UsedOnProject}
	Jobs     = Target{table: "job_custom_field_values", column: "job_id", usedOn: UsedOnJob}
)

// fieldUsedSQL matches a field (aliased f) used on the target.
func (t Target) fieldUsedSQL() string {
	if t.usedOn == UsedOnJob {
		return "f.used_on_jobs"
	}
	return "f.used_on_projects"
}

// Value is a project's or job's value for one field. Value is a string (text, URL, YYYY-MM-DD
// date), a number, a boolean, an Option (single select) or a list of Options (multi select).
type Value struct {
	FieldID string `json:"fieldId"`
	Key     string `json:"key"`
	Name    string `json:"name"`
	Type    string `json:"type"`
	Value   any    `json:"value"`
}

// StoredValues are values as they are stored, by field ID: a select's value is an option ID, or a
// list of them. The app reads these beside the fields themselves.
type StoredValues map[string]json.RawMessage

func dropOptionsFromValues(ctx context.Context, tx DB, field Field, removed []string) error {
	for _, target := range []Target{Projects, Jobs} {
		if field.Type == TypeSingleSelect {
			if _, err := tx.Exec(ctx, `delete from `+target.table+` where field_id = $1 and value #>> '{}' = any($2::text[])`,
				field.ID, removed); err != nil {
				return fmt.Errorf("clear removed options: %w", err)
			}
			continue
		}
		if _, err := tx.Exec(ctx, `update `+target.table+` v set value = coalesce((
				select jsonb_agg(e) from jsonb_array_elements(v.value) e where not (e #>> '{}' = any($2::text[]))
			), '[]'::jsonb), updated_at = now()
			where v.field_id = $1 and v.value ?| $2::text[]`, field.ID, removed); err != nil {
			return fmt.Errorf("remove options from values: %w", err)
		}
		if _, err := tx.Exec(ctx, `delete from `+target.table+` where field_id = $1 and value = '[]'::jsonb`, field.ID); err != nil {
			return fmt.Errorf("clear empty values: %w", err)
		}
	}
	return nil
}

// Values returns the values set on one project or job, in the fields' order. The caller checks it
// is accessible.
func Values(ctx context.Context, db DB, target Target, organizationID, id string) ([]Value, error) {
	stored, err := ValuesByID(ctx, db, target, organizationID, []string{id})
	if err != nil {
		return nil, err
	}
	values := []Value{}
	if len(stored[id]) == 0 {
		return values, nil
	}
	fields, err := List(ctx, db, organizationID)
	if err != nil {
		return nil, err
	}
	for _, field := range fields {
		raw, ok := stored[id][field.ID]
		if !ok {
			continue
		}
		value, err := present(field, raw)
		if err != nil {
			return nil, err
		}
		if value == nil {
			continue
		}
		if selected, ok := value.([]Option); ok && len(selected) == 0 {
			continue
		}
		values = append(values, Value{FieldID: field.ID, Key: field.Key, Name: field.Name, Type: field.Type, Value: value})
	}
	return values, nil
}

// ValuesByID returns the stored values of many projects or jobs in one query, by ID. One without
// values is left out. The caller checks they are accessible.
func ValuesByID(ctx context.Context, db DB, target Target, organizationID string, ids []string) (map[string]StoredValues, error) {
	out := map[string]StoredValues{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := db.Query(ctx, `select v.`+target.column+`, v.field_id::text, v.value from `+target.table+` v
		join custom_fields f on f.id = v.field_id
		where v.`+target.column+` = any($2::text[]) and f.organization_id = $1 and `+target.fieldUsedSQL(),
		organizationID, ids)
	if err != nil {
		return nil, fmt.Errorf("list custom field values: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, fieldID string
		var value json.RawMessage
		if err := rows.Scan(&id, &fieldID, &value); err != nil {
			return nil, fmt.Errorf("scan custom field value: %w", err)
		}
		if out[id] == nil {
			out[id] = StoredValues{}
		}
		out[id][fieldID] = value
	}
	return out, rows.Err()
}

// present turns a stored value into its API shape: select option IDs become options.
func present(field Field, raw []byte) (any, error) {
	if !field.IsSelect() {
		decoder := json.NewDecoder(bytes.NewReader(raw))
		decoder.UseNumber()
		var value any
		if err := decoder.Decode(&value); err != nil {
			return nil, fmt.Errorf("decode custom field value: %w", err)
		}
		return value, nil
	}
	byID := make(map[string]Option, len(field.Options))
	for _, option := range field.Options {
		byID[option.ID] = option
	}
	if field.Type == TypeSingleSelect {
		var id string
		if err := json.Unmarshal(raw, &id); err != nil {
			return nil, fmt.Errorf("decode custom field value: %w", err)
		}
		if option, ok := byID[id]; ok {
			return option, nil
		}
		return nil, nil
	}
	var ids []string
	if err := json.Unmarshal(raw, &ids); err != nil {
		return nil, fmt.Errorf("decode custom field value: %w", err)
	}
	selected := make([]Option, 0, len(ids))
	for _, id := range ids {
		if option, ok := byID[id]; ok {
			selected = append(selected, option)
		}
	}
	return selected, nil
}

// fieldsForWrite reads the named fields, by key or ID, and keeps their options from changing until
// the transaction ends. A name no field has is missing from the answer.
func fieldsForWrite(ctx context.Context, tx DB, organizationID string, names []string) (map[string]Field, error) {
	rows, err := tx.Query(ctx, `select `+fieldColumns+` from custom_fields f
		where f.organization_id = $1 and (f.key = any($2::text[]) or f.id::text = any($2::text[]))
		order by f.id for share`, organizationID, names)
	if err != nil {
		return nil, fmt.Errorf("read custom fields: %w", err)
	}
	fields, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Field, error) { return scanField(row) })
	if err != nil {
		return nil, fmt.Errorf("read custom fields: %w", err)
	}
	if err := loadOptions(ctx, tx, fields); err != nil {
		return nil, err
	}
	byName := make(map[string]Field, 2*len(fields))
	for _, field := range fields {
		byName[field.Key] = field
		byName[field.ID] = field
	}
	return byName, nil
}

// checkedValues are values ready to store: set[i] gets stored[i], and cleared lose theirs.
type checkedValues struct{ cleared, set, stored []string }

func checkValues(ctx context.Context, tx DB, target Target, organizationID string, values map[string]json.RawMessage) (checkedValues, error) {
	var out checkedValues
	if len(values) == 0 {
		return out, invalid("customFields", "provide at least one field")
	}
	if len(values) > MaxValuesWrite {
		return out, invalid("customFields", fmt.Sprintf("set at most %d fields at once", MaxValuesWrite))
	}
	names := slices.Sorted(maps.Keys(values))
	trimmed := make([]string, len(names))
	for i, name := range names {
		trimmed[i] = strings.TrimSpace(name)
	}
	fields, err := fieldsForWrite(ctx, tx, organizationID, trimmed)
	if err != nil {
		return out, err
	}
	seen := map[string]string{}
	for i, name := range names {
		label := "customFields." + name
		field, ok := fields[trimmed[i]]
		if !ok {
			return out, invalid(label, "no custom field has this key")
		}
		if other, dup := seen[field.ID]; dup {
			return out, invalid(label, "names the same field as customFields."+other)
		}
		seen[field.ID] = name
		if !field.usedOn(target) {
			return out, invalid(label, "is not used on "+target.usedOn+"s")
		}
		raw := bytes.TrimSpace(values[name])
		if len(raw) == 0 || bytes.Equal(raw, []byte("null")) {
			out.cleared = append(out.cleared, field.ID)
			continue
		}
		value, err := Normalize(field, raw)
		if err != nil {
			var validation ValidationError
			if errors.As(err, &validation) {
				return out, invalid(label, validation.Message)
			}
			return out, err
		}
		out.set = append(out.set, field.ID)
		out.stored = append(out.stored, string(value))
	}
	return out, nil
}

// CheckValues reports why SetValues would refuse the values, for work that must be checked before
// the project or job they are for exists.
func CheckValues(ctx context.Context, db DB, target Target, organizationID string, values map[string]json.RawMessage) error {
	_, err := checkValues(ctx, db, target, organizationID, values)
	return err
}

// SetValues sets or (with JSON null) clears values, keyed by field key or ID, the same ones on
// every given project or job. Values for fields left out are kept. Run it in a transaction; the
// caller checks each one is writable.
func SetValues(ctx context.Context, tx DB, target Target, organizationID, userID string, ids []string, values map[string]json.RawMessage) error {
	checked, err := checkValues(ctx, tx, target, organizationID, values)
	if err != nil {
		return err
	}
	if len(checked.cleared) > 0 {
		if _, err := tx.Exec(ctx, `delete from `+target.table+` where `+target.column+` = any($1::text[]) and field_id = any($2::uuid[])`,
			ids, checked.cleared); err != nil {
			return fmt.Errorf("clear custom field values: %w", err)
		}
	}
	if len(checked.set) > 0 {
		if _, err := tx.Exec(ctx, `insert into `+target.table+` (`+target.column+`, field_id, value, updated_by_user_id)
			select i.id, v.field_id, v.value::jsonb, $4
			from unnest($1::text[]) i(id) cross join unnest($2::uuid[], $3::text[]) v(field_id, value)
			order by i.id, v.field_id
			on conflict (`+target.column+`, field_id) do update set value = excluded.value,
				updated_by_user_id = excluded.updated_by_user_id, updated_at = now()`,
			ids, checked.set, checked.stored, userID); err != nil {
			return fmt.Errorf("set custom field values: %w", err)
		}
	}
	return nil
}

// Normalize checks a value against the field and returns the JSON to store. Select values name
// options by ID or by value.
func Normalize(field Field, raw []byte) ([]byte, error) {
	switch field.Type {
	case TypeText, TypeURL, TypeDate:
		var value string
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, invalid("value", "must be a string")
		}
		value = strings.TrimSpace(value)
		switch field.Type {
		case TypeText:
			if value == "" || utf8.RuneCountInString(value) > MaxTextLength {
				return nil, invalid("value", fmt.Sprintf("must be 1 to %d characters", MaxTextLength))
			}
		case TypeURL:
			parsed, err := url.Parse(value)
			if err != nil || len(value) > MaxURLLength || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
				return nil, invalid("value", "must be an http or https URL")
			}
		case TypeDate:
			if _, err := time.Parse(time.DateOnly, value); err != nil {
				return nil, invalid("value", "must be a date in YYYY-MM-DD form")
			}
		}
		return json.Marshal(value)
	case TypeNumber:
		// Decode into any: json.Number alone would also accept a quoted "12".
		var decoded any
		decoder := json.NewDecoder(bytes.NewReader(raw))
		decoder.UseNumber()
		if err := decoder.Decode(&decoded); err != nil {
			return nil, invalid("value", "must be a number")
		}
		number, ok := decoded.(json.Number)
		if !ok {
			return nil, invalid("value", "must be a number")
		}
		parsed, err := strconv.ParseFloat(number.String(), 64)
		if err != nil || math.IsInf(parsed, 0) || math.IsNaN(parsed) {
			return nil, invalid("value", "must be a number")
		}
		return []byte(number.String()), nil
	case TypeCheckbox:
		var value bool
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, invalid("value", "must be true or false")
		}
		return json.Marshal(value)
	case TypeSingleSelect:
		var choice string
		if err := json.Unmarshal(raw, &choice); err != nil {
			return nil, invalid("value", "must be an option ID or value")
		}
		id, ok := findOption(field, choice)
		if !ok {
			return nil, invalid("value", "is not an option of this field")
		}
		return json.Marshal(id)
	case TypeMultiSelect:
		var choices []string
		if err := json.Unmarshal(raw, &choices); err != nil || len(choices) == 0 {
			return nil, invalid("value", "must be a non-empty list of option IDs or values")
		}
		ids := make([]string, 0, len(choices))
		seen := map[string]struct{}{}
		for _, choice := range choices {
			id, ok := findOption(field, choice)
			if !ok {
				return nil, invalid("value", fmt.Sprintf("%q is not an option of this field", choice))
			}
			if _, dup := seen[id]; dup {
				continue
			}
			seen[id] = struct{}{}
			ids = append(ids, id)
		}
		return json.Marshal(ids)
	}
	return nil, fmt.Errorf("unknown custom field type %q", field.Type)
}

// findOption matches an option by ID, then by value ignoring case.
func findOption(field Field, choice string) (string, bool) {
	choice = strings.TrimSpace(choice)
	for _, option := range field.Options {
		if option.ID == choice {
			return option.ID, true
		}
	}
	for _, option := range field.Options {
		if strings.EqualFold(option.Value, choice) {
			return option.ID, true
		}
	}
	return "", false
}

// ProjectValuesSQL is a project's stored values as a JSON object by field ID, for a query of
// projects. projectID names the project's ID there.
func ProjectValuesSQL(projectID string) string {
	return `coalesce((select jsonb_object_agg(cfv.field_id, cfv.value)
		from project_custom_field_values cfv join custom_fields cf on cf.id = cfv.field_id and cf.used_on_projects
		where cfv.project_id = ` + projectID + `), '{}'::jsonb)`
}

// Usage is how many projects and jobs hold a value for a field.
type Usage struct {
	ProjectCount int `json:"projectCount"`
	JobCount     int `json:"jobCount"`
}

// CountUsage counts the projects and jobs with a value for a field, by ID.
func CountUsage(ctx context.Context, db DB, organizationID, fieldID string) (Usage, error) {
	var usage Usage
	err := db.QueryRow(ctx, `select
			(select count(*)::int from project_custom_field_values v where v.field_id = f.id),
			(select count(*)::int from job_custom_field_values v where v.field_id = f.id)
		from custom_fields f where f.organization_id = $1 and f.id::text = $2`, organizationID, fieldID).
		Scan(&usage.ProjectCount, &usage.JobCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return Usage{}, ErrNotFound
	}
	if err != nil {
		return Usage{}, fmt.Errorf("count custom field values: %w", err)
	}
	return usage, nil
}
