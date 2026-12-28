// Package glossarypicture stores and reads the pictures of glossary concepts. A concept's figure
// is either a reference from another tool, such as a web address, or the id of a stored picture
// that belongs to the glossary. go-svc, the public API and the glossary interchange lambda share it.
package glossarypicture

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
)

const (
	// Surface marks a stored file as a glossary picture (metadata uploadSurface). Its metadata
	// also names the glossary, whose readers may open it. The web app reads both in
	// src/lib/glossary/glossary-picture-access.ts.
	Surface = "glossary_concept"
	// MaxBytes bounds one picture. The web app and Iris say the same limit.
	MaxBytes = 5 << 20
	// ExportMaxBytes bounds the pictures inside one exported file, so that the file, in which they
	// take a third more room, stays under the 25 MB an import accepts.
	ExportMaxBytes = 15 << 20

	fileIDPrefix = "file_"
)

var (
	// ErrTooLarge is a picture that is empty or over MaxBytes.
	ErrTooLarge = errors.New("glossary picture is empty or too large")
	// ErrUnsupported is a file that is not a PNG, JPEG or WebP picture.
	ErrUnsupported = errors.New("glossary picture is not a PNG, JPEG or WebP image")
)

var extensions = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}

// DB is a pool or a transaction.
type DB interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// Picture is a picture's file.
type Picture struct {
	Filename    string
	ContentType string
	Content     []byte
}

// Stored is a picture as stored_files has it.
type Stored struct {
	ID, Filename, ContentType, SHA256 string
	ByteSize                          int64
	location, key                     string
}

// Owner is the glossary a picture belongs to. UserID is blank when nobody added it by hand.
type Owner struct {
	OrganizationID, GlossaryID, UserID string
}

// IsFileID reports whether a figure names a stored picture, as opposed to something elsewhere.
func IsFileID(figure string) bool {
	id, ok := strings.CutPrefix(figure, fileIDPrefix)
	return ok && uuid.Validate(id) == nil
}

// New checks a picture's size and its type, which it reads from the content.
func New(filename string, content []byte) (Picture, error) {
	if len(content) == 0 || len(content) > MaxBytes {
		return Picture{}, ErrTooLarge
	}
	contentType := http.DetectContentType(content)
	extension, ok := extensions[contentType]
	if !ok {
		return Picture{}, ErrUnsupported
	}
	filename = path.Base(strings.ReplaceAll(strings.TrimSpace(filename), `\`, "/"))
	if filename == "." || filename == "/" {
		filename = "picture"
	}
	if path.Ext(filename) == "" {
		filename += extension
	}
	return Picture{Filename: filename, ContentType: contentType, Content: content}, nil
}

// SHA256 is the picture's checksum as stored_files keeps it.
func (p Picture) SHA256() string {
	sum := sha256.Sum256(p.Content)
	return hex.EncodeToString(sum[:])
}

// Store saves a picture for a glossary and returns its id, which goes in a concept's figure.
func Store(ctx context.Context, db DB, objects *objectstore.Registry, owner Owner, picture Picture) (string, error) {
	id := fileIDPrefix + uuid.NewString()
	ref, _, err := objects.Put(ctx, objectstore.PutInput{
		// The interchange lambda may read and write under this prefix only. The name can hold
		// anything, so it stays out of the key.
		Key:         fmt.Sprintf("glossary-interchange/%s/%s/pictures/%s%s", owner.OrganizationID, owner.GlossaryID, id, extensions[picture.ContentType]),
		Body:        bytes.NewReader(picture.Content),
		Size:        int64(len(picture.Content)),
		ContentType: picture.ContentType,
	})
	if err != nil {
		return "", fmt.Errorf("store glossary picture: %w", err)
	}
	metadata, err := json.Marshal(map[string]string{"uploadSurface": Surface, "glossaryId": owner.GlossaryID})
	if err != nil {
		return "", err
	}
	if _, err := db.Exec(ctx, `
        insert into stored_files (
            id, organization_id, created_by_user_id, role, source_kind,
            storage_provider, storage_key, storage_url, filename, content_type, byte_size, sha256, metadata
        ) values ($1, $2, nullif($3, '')::uuid, 'asset', 'editor_upload', $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
		id, owner.OrganizationID, owner.UserID, ref.LocationID, ref.Key, fmt.Sprintf("object://%s/%s", ref.LocationID, ref.Key),
		picture.Filename, picture.ContentType, len(picture.Content), picture.SHA256(), string(metadata)); err != nil {
		return "", fmt.Errorf("record glossary picture: %w", err)
	}
	return id, nil
}

// Find returns the glossary's pictures that have one of the ids or checksums, oldest first.
func Find(ctx context.Context, db DB, organizationID, glossaryID string, ids, checksums []string) ([]Stored, error) {
	if len(ids) == 0 && len(checksums) == 0 {
		return nil, nil
	}
	rows, err := db.Query(ctx, `
        select id, filename, content_type, sha256, byte_size, storage_provider, storage_key
        from stored_files
        where organization_id = $1 and role = 'asset'
          and metadata->>'uploadSurface' = '`+Surface+`' and metadata->>'glossaryId' = $2
          and (id = any($3::text[]) or sha256 = any($4::text[]))
        order by created_at, id`, organizationID, glossaryID, ids, checksums)
	if err != nil {
		return nil, fmt.Errorf("find glossary pictures: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Stored, error) {
		var s Stored
		err := row.Scan(&s.ID, &s.Filename, &s.ContentType, &s.SHA256, &s.ByteSize, &s.location, &s.key)
		return s, err
	})
}

// Exists reports whether id is a picture of the glossary.
func Exists(ctx context.Context, db DB, organizationID, glossaryID, id string) (bool, error) {
	found, err := Find(ctx, db, organizationID, glossaryID, []string{id}, nil)
	return len(found) > 0, err
}

// LoadForExport reads the pictures that the figures name, by id, up to ExportMaxBytes together. It
// also returns how many it left out, because the file would grow too large or a picture is gone.
func LoadForExport(ctx context.Context, db DB, objects *objectstore.Registry, organizationID, glossaryID string, figures []string) (map[string]Picture, int, error) {
	wanted := make([]string, 0)
	seen := map[string]bool{}
	for _, figure := range figures {
		if IsFileID(figure) && !seen[figure] {
			seen[figure] = true
			wanted = append(wanted, figure)
		}
	}
	if len(wanted) == 0 || objects == nil {
		return nil, len(wanted), nil
	}
	stored, err := Find(ctx, db, organizationID, glossaryID, wanted, nil)
	if err != nil {
		return nil, 0, err
	}
	pictures := make(map[string]Picture, len(stored))
	var total int64
	for _, s := range stored {
		if total+s.ByteSize > ExportMaxBytes {
			continue
		}
		content, err := read(ctx, objects, s)
		if errors.Is(err, objectstore.ErrNotFound) || errors.Is(err, objectstore.ErrUnknownLocation) {
			continue
		}
		if err != nil {
			return nil, 0, err
		}
		total += int64(len(content))
		pictures[s.ID] = Picture{Filename: s.Filename, ContentType: s.ContentType, Content: content}
	}
	return pictures, len(wanted) - len(pictures), nil
}

func read(ctx context.Context, objects *objectstore.Registry, s Stored) ([]byte, error) {
	store, err := objects.Resolve(s.location)
	if err != nil {
		return nil, fmt.Errorf("open glossary picture store: %w", err)
	}
	body, _, err := store.Get(ctx, s.key)
	if err != nil {
		return nil, fmt.Errorf("read glossary picture: %w", err)
	}
	defer func() { _ = body.Close() }()
	content, err := io.ReadAll(io.LimitReader(body, MaxBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read glossary picture: %w", err)
	}
	return content, nil
}
