package main

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"github.com/hyperlocalise/hyperlocalise/internal/glossarypicture"
	"github.com/hyperlocalise/hyperlocalise/internal/i18n/glossaryexport"
	"github.com/hyperlocalise/hyperlocalise/internal/objectstore"
	"github.com/jackc/pgx/v5/pgxpool"
)

// documentPicture is a picture that a TBX file holds. Encoded is nil when the file names a picture
// it does not have.
type documentPicture struct {
	Filename string
	Encoded  *string
}

// newPicture is a picture of the file that the glossary does not have yet, for these concepts.
type newPicture struct {
	picture  glossarypicture.Picture
	concepts []int
}

type tbxItem struct {
	Type string `xml:"type,attr"`
	Text string `xml:",chardata"`
}

type tbxItems struct {
	Items  []tbxItem  `xml:"item"`
	Groups []tbxItems `xml:"itemGrp"`
	Sets   []tbxItems `xml:"itemSet"`
}

func (i tbxItems) text(itemType string) *string {
	for _, item := range i.Items {
		if strings.EqualFold(strings.TrimSpace(item.Type), itemType) {
			return &item.Text
		}
	}
	for _, nested := range [][]tbxItems{i.Groups, i.Sets} {
		for _, items := range nested {
			if text := items.text(itemType); text != nil {
				return text
			}
		}
	}
	return nil
}

type tbxRefObjects struct {
	Objects []struct {
		ID string `xml:"id,attr"`
		tbxItems
	} `xml:"refObject"`
}

// tbxBack is what follows the entries: TBX 2 calls the lists refObjectList, TBX 3 refObjectSec.
type tbxBack struct {
	Lists    []tbxRefObjects `xml:"text>back>refObjectList"`
	Sections []tbxRefObjects `xml:"text>back>refObjectSec"`
}

// pictures returns the base64 of each object that has data, by id.
func (b tbxBack) pictures() map[string]*string {
	pictures := map[string]*string{}
	for _, lists := range [][]tbxRefObjects{b.Lists, b.Sections} {
		for _, list := range lists {
			for _, object := range list.Objects {
				if data := object.text("data"); data != nil {
					pictures[strings.TrimSpace(object.ID)] = data
				}
			}
		}
	}
	return pictures
}

// applyTBXFigure reads an entry's first picture: one inside the document, or a reference to
// something elsewhere.
func applyTBXFigure(c *interchangeConcept, e tbxEntry, pictures map[string]*string) {
	descrips := append([]tbxDescrip{}, e.Descrips...)
	xrefs := append([]tbxDescrip{}, e.Xrefs...)
	for _, group := range e.DescripGrps {
		descrips = append(descrips, group.Descrip)
		xrefs = append(xrefs, group.Xrefs...)
	}
	for _, d := range descrips {
		if !strings.EqualFold(strings.TrimSpace(d.Type), "figure") {
			continue
		}
		c.Present.Figure = true
		text, target := strings.TrimSpace(d.Text), strings.TrimPrefix(strings.TrimSpace(d.Target), "#")
		switch encoded, ok := pictures[target]; {
		case target == "":
			c.Figure = text
		case ok:
			c.Figure, c.Picture = target, &documentPicture{Filename: text, Encoded: encoded}
		case glossarypicture.IsFileID(target), strings.ContainsAny(target, "./"):
			// One of our own pictures that did not fit in the file, or an address.
			c.Figure = target
		default:
			c.Picture = &documentPicture{Filename: text}
		}
		return
	}
	for _, x := range xrefs {
		if target := strings.TrimSpace(x.Target); target != "" && strings.EqualFold(strings.TrimSpace(x.Type), "xGraphic") {
			c.Figure, c.Present.Figure = target, true
			return
		}
	}
}

// decode reads a picture, or says in a diagnostic's code and message why it can't.
func (p documentPicture) decode() (picture glossarypicture.Picture, code, message string) {
	if p.Encoded == nil {
		return picture, "picture_missing", "The file names a picture that it does not contain. The concept was imported without it."
	}
	encoded := strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return -1
		}
		return r
	}, *p.Encoded)
	if _, data, ok := strings.Cut(encoded, ";base64,"); ok {
		encoded = data
	}
	content, err := base64.RawStdEncoding.DecodeString(strings.TrimRight(encoded, "="))
	if err == nil {
		picture, err = glossarypicture.New(p.Filename, content)
	}
	switch {
	case err == nil:
		return picture, "", ""
	case errors.Is(err, glossarypicture.ErrTooLarge):
		return picture, "picture_too_large", "The picture is empty or larger than 5 MB. The concept was imported without it."
	default:
		return picture, "picture_unsupported", "The picture is not a PNG, JPEG or WebP image. The concept was imported without it."
	}
}

// decodedPicture is what documentPicture.decode returned, with the picture's checksum.
type decodedPicture struct {
	picture                 glossarypicture.Picture
	checksum, code, message string
}

// pictureDecoder decodes each picture of a document once, because many concepts can show the same
// one.
type pictureDecoder map[*string]decodedPicture

func (d pictureDecoder) decode(p documentPicture) decodedPicture {
	if decoded, ok := d[p.Encoded]; ok {
		return decoded
	}
	var decoded decodedPicture
	decoded.picture, decoded.code, decoded.message = p.decode()
	if decoded.code == "" {
		decoded.checksum = decoded.picture.SHA256()
	}
	d[p.Encoded] = decoded
	return decoded
}

// resolvePictures sets each concept's figure to a stored picture of the glossary where the file has
// one. A picture that the glossary already has keeps its id, so importing an unchanged file changes
// nothing. The others are returned for storePictures; until then their figure is an id that names
// nothing, which is all a preview needs. A figure that names a picture of another glossary is left
// out, and so is a picture that can't be read: the concept keeps the picture it has.
func resolvePictures(ctx context.Context, db glossarypicture.DB, organizationID, glossaryID string, concepts []interchangeConcept) ([]newPicture, []interchangeImportDiagnostic, error) {
	var diagnostics []interchangeImportDiagnostic
	leaveOut := func(c *interchangeConcept, code, message string) {
		c.Figure, c.Present.Figure, c.Picture = "", false, nil
		diagnostics = append(diagnostics, interchangeImportDiagnostic{
			Severity: "warning", Code: code, Message: message,
			Concept: c.ID, Field: "figure", SourceRow: c.SourceRow, TermText: c.PrimaryTerm,
		})
	}
	decoder, pictures := pictureDecoder{}, map[int]decodedPicture{}
	var ids, checksums []string
	for i := range concepts {
		c := &concepts[i]
		if c.Picture != nil {
			decoded := decoder.decode(*c.Picture)
			c.Picture = nil
			if decoded.code != "" {
				leaveOut(c, decoded.code, decoded.message)
				continue
			}
			pictures[i] = decoded
			checksums = append(checksums, decoded.checksum)
		}
		if glossarypicture.IsFileID(c.Figure) {
			ids = append(ids, c.Figure)
		}
	}
	stored, err := glossarypicture.Find(ctx, db, organizationID, glossaryID, ids, checksums)
	if err != nil {
		return nil, nil, err
	}
	checksumByID, idByChecksum := map[string]string{}, map[string]string{}
	for _, s := range stored {
		checksumByID[s.ID] = s.SHA256
		if idByChecksum[s.SHA256] == "" {
			idByChecksum[s.SHA256] = s.ID
		}
	}
	var added []newPicture
	addedAt := map[string]int{}
	for i := range concepts {
		c := &concepts[i]
		decoded, inFile := pictures[i]
		if !inFile {
			if glossarypicture.IsFileID(c.Figure) && checksumByID[c.Figure] == "" {
				leaveOut(c, "picture_missing", "The picture belongs to another glossary and is not in the file. The concept was imported without it.")
			}
			continue
		}
		checksum := decoded.checksum
		if checksumByID[c.Figure] == checksum {
			continue
		}
		if id := idByChecksum[checksum]; id != "" {
			c.Figure = id
			continue
		}
		at, ok := addedAt[checksum]
		if !ok {
			at = len(added)
			addedAt[checksum] = at
			added = append(added, newPicture{picture: decoded.picture})
		}
		added[at].concepts = append(added[at].concepts, i)
		c.Figure = "file_" + uuid.NewString()
	}
	return added, diagnostics, nil
}

// storePictures saves the file's new pictures before the concepts that show them. A run that is
// tried again finds them.
func storePictures(ctx context.Context, db glossarypicture.DB, objects *objectstore.Registry, owner glossarypicture.Owner, concepts []interchangeConcept, added []newPicture) error {
	for _, n := range added {
		id, err := glossarypicture.Store(ctx, db, objects, owner, n.picture)
		if err != nil {
			return err
		}
		for _, i := range n.concepts {
			concepts[i].Figure = id
		}
	}
	return nil
}

// picturesLeftOutDiagnostic tells the export's report that the file lacks some of the pictures.
func picturesLeftOutDiagnostic(leftOut int) interchangeImportDiagnostic {
	return interchangeImportDiagnostic{
		Severity: "warning", Code: "pictures_left_out", Field: "figure",
		Message: fmt.Sprintf("Pictures left out of the file: %d. A file holds up to 15 MB of pictures, and a picture that is no longer stored can't be exported.", leftOut),
	}
}

// encodeTBXWithPictures also returns how many pictures did not fit in the file.
func encodeTBXWithPictures(ctx context.Context, pool *pgxpool.Pool, objects *objectstore.Registry, organizationID, glossaryID string, glossary exportGlossary, concepts []interchangeConcept) ([]byte, int, error) {
	exported := toGlossaryExportConcepts(concepts)
	leftOut, err := glossaryexport.LoadPictures(ctx, pool, objects, organizationID, glossaryID, exported)
	if err != nil {
		return nil, 0, err
	}
	body, err := glossaryexport.SerializeTBX(glossary.SourceLocale, glossary.Name, exported)
	return body, leftOut, err
}
