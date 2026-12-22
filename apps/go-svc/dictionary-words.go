package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/text/cases"
	"golang.org/x/text/language"
	"golang.org/x/text/unicode/norm"
)

const (
	dictionaryMaxWordLength    = 64
	dictionaryMaxWords         = 20000
	dictionaryMaxResolvedWords = 5000
	dictionaryMaxResolvedBytes = 256 * 1024
)

// BOLT OPTIMIZATION: Reuse package-level Caser to avoid allocation on every normalization.
var englishLowerCaser = cases.Lower(language.English)

type normalizedDictionaryWord struct{ word, folded string }

func isASCII(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] >= utf8.RuneSelf {
			return false
		}
	}
	return true
}

// dictionaryEntryText is raw as it would be stored: trimmed, NFC, and with each
// run of spaces made one space.
func dictionaryEntryText(raw string) string {
	text := trimDictionaryInput(raw)
	// BOLT OPTIMIZATION: Bypass NFC normalization for plain ASCII strings.
	if !isASCII(text) {
		text = norm.NFC.String(text)
	}
	if !strings.ContainsFunc(text, isDictionaryTrimRune) {
		return text
	}
	return strings.Join(strings.FieldsFunc(text, isDictionaryTrimRune), " ")
}

// normalizeDictionaryWord checks one accepted word or phrase. Keep its rules in
// step with spellcheck.NormalizeWord, which reads the stored words, and with
// normalizeSpellcheckWord in the web app.
func normalizeDictionaryWord(raw string) (normalizedDictionaryWord, bool) {
	word := dictionaryEntryText(raw)
	if utf8.RuneCountInString(word) > dictionaryMaxWordLength {
		return normalizedDictionaryWord{}, false
	}
	hasLetterOrDigit := false
	for _, char := range word {
		switch {
		case unicode.IsLetter(char) || unicode.Is(unicode.Nd, char):
			hasLetterOrDigit = true
		case unicode.IsMark(char) || strings.ContainsRune("'’ʼʻ-‐‑ .&", char):
		default:
			return normalizedDictionaryWord{}, false
		}
	}
	if !hasLetterOrDigit {
		return normalizedDictionaryWord{}, false
	}
	return normalizedDictionaryWord{word, englishLowerCaser.String(word)}, true
}

func parseDictionaryWords(content string) []normalizedDictionaryWord {
	// BOLT OPTIMIZATION: Pre-allocate result and seen map based on line count hint.
	linesCount := strings.Count(content, "\n") + 1
	result := make([]normalizedDictionaryWord, 0, min(linesCount, dictionaryMaxWords))
	seen := make(map[string]bool, min(linesCount, dictionaryMaxWords))

	// BOLT OPTIMIZATION: Stream lines with IndexByte instead of allocating a []string slice via strings.Split.
	for len(content) > 0 {
		var line string
		if idx := strings.IndexByte(content, '\n'); idx >= 0 {
			line = content[:idx]
			content = content[idx+1:]
		} else {
			line = content
			content = ""
		}

		trimmed := trimDictionaryInput(line)
		if strings.HasPrefix(trimmed, "#") {
			continue
		}
		word, ok := normalizeDictionaryWord(trimmed)
		if !ok || seen[word.folded] {
			continue
		}
		seen[word.folded] = true
		result = append(result, word)
	}
	return result
}

type dictionaryWordAuthor struct {
	UserID string `json:"userId"`
	Name   string `json:"name"`
}

type dictionaryWordRecord struct {
	ID        string                `json:"id"`
	Locale    string                `json:"locale"`
	Word      string                `json:"word"`
	CreatedAt string                `json:"createdAt"`
	CreatedBy *dictionaryWordAuthor `json:"createdBy"`
	Source    string                `json:"source"`
	// MatchCase accepts the word only as written, not in other casings.
	MatchCase bool `json:"matchCase"`
}

// dictionaryWordSelect reads words with their author; scanDictionaryWord scans its columns.
const dictionaryWordSelect = `w.id,w.locale,w.word,w.created_at,w.source,w.match_case,w.created_by_user_id,u.first_name,u.last_name,u.email`

func scanDictionaryWord(row pgx.Row) (dictionaryWordRecord, error) {
	var word dictionaryWordRecord
	var created time.Time
	var userID, firstName, lastName, email *string
	err := row.Scan(&word.ID, &word.Locale, &word.Word, &created, &word.Source, &word.MatchCase, &userID, &firstName, &lastName, &email)
	word.CreatedAt = created.UTC().Format("2006-01-02T15:04:05.000Z")
	if userID != nil {
		word.CreatedBy = &dictionaryWordAuthor{UserID: *userID, Name: activityLogPersonName(firstName, lastName, email)}
	}
	return word, err
}

type dictionaryWordPayload struct {
	Locale   string `json:"locale"`
	Word     string `json:"word"`
	Content  string `json:"content"`
	DryRun   bool   `json:"dryRun"`
	Origin   string `json:"origin"`
	FileName string `json:"fileName"`
	// MatchCase applies to every word added.
	MatchCase bool `json:"matchCase"`
}

type dictionaryWordPatchPayload struct {
	MatchCase *bool `json:"matchCase"`
}

// Reasons an imported line was skipped.
const (
	dictionarySkipExisting  = "already_in_dictionary"
	dictionarySkipDuplicate = "duplicate_in_file"
	dictionarySkipInvalid   = "invalid_characters"
	dictionarySkipTooLong   = "too_long"
	dictionarySkipLimit     = "limit_reached"

	dictionaryMaxSkippedLines   = 200
	dictionarySkippedWordLength = 80
	dictionaryMaxBulkWords      = 500
	// dictionaryEventWords is how many words an activity event names.
	dictionaryEventWords = 5
)

type dictionarySkippedLine struct {
	Line   int    `json:"line"`
	Word   string `json:"word"`
	Reason string `json:"reason"`
}

type dictionaryImportResult struct {
	Imported     int                     `json:"imported"`
	Skipped      int                     `json:"skipped"`
	Duplicates   int                     `json:"duplicates"`
	Invalid      int                     `json:"invalid"`
	SkippedLines []dictionarySkippedLine `json:"skippedLines"`
	// repeated counts lines that repeat an earlier line of the same content.
	repeated int
}

// dictionaryLine is one word of submitted content, with its 1-based line number.
type dictionaryLine struct {
	line int
	text string
	word normalizedDictionaryWord
}

// parseDictionaryLines reads content as parseDictionaryWords does, and also
// returns the lines it skipped as invalid or repeated. Blank lines and lines
// starting with # are ignored.
func parseDictionaryLines(content string, result *dictionaryImportResult) []dictionaryLine {
	lines := []dictionaryLine{}
	seen := map[string]bool{}
	number := 0
	for len(content) > 0 {
		var line string
		if idx := strings.IndexByte(content, '\n'); idx >= 0 {
			line, content = content[:idx], content[idx+1:]
		} else {
			line, content = content, ""
		}
		number++
		trimmed := trimDictionaryInput(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		word, ok := normalizeDictionaryWord(trimmed)
		switch {
		case !ok && utf8.RuneCountInString(dictionaryEntryText(trimmed)) > dictionaryMaxWordLength:
			result.Invalid++
			result.skip(number, trimmed, dictionarySkipTooLong)
		case !ok:
			result.Invalid++
			result.skip(number, trimmed, dictionarySkipInvalid)
		case seen[word.folded]:
			result.Duplicates++
			result.repeated++
			result.skip(number, trimmed, dictionarySkipDuplicate)
		default:
			seen[word.folded] = true
			lines = append(lines, dictionaryLine{line: number, text: trimmed, word: word})
		}
	}
	return lines
}

func (r *dictionaryImportResult) skip(line int, text, reason string) {
	if len(r.SkippedLines) >= dictionaryMaxSkippedLines {
		return
	}
	if runes := []rune(text); len(runes) > dictionarySkippedWordLength {
		text = string(runes[:dictionarySkippedWordLength])
	}
	r.SkippedLines = append(r.SkippedLines, dictionarySkippedLine{Line: line, Word: text, Reason: reason})
}

func dictionaryLocale(raw string) (string, error) {
	canonical, ok := parseCanonicalLocale(raw)
	if !ok {
		return "", invalidDictionary()
	}
	return canonical, nil
}

func (api *dictionaryAPI) exportDictionaryWords(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	if !r.URL.Query().Has("locale") {
		return api.exportAllDictionaryWords(r, d)
	}
	locale, err := dictionaryLocale(r.URL.Query().Get("locale"))
	if err != nil {
		return nil, 0, err
	}
	rows, err := api.pool.Query(r.Context(), `select word from spellcheck_word_library_words where library_id=$1 and locale=$2 order by word`, d.ID, locale)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	words := []string{}
	for rows.Next() {
		var word string
		if err := rows.Scan(&word); err != nil {
			return nil, 0, err
		}
		words = append(words, word)
	}
	return dictionaryExport{locale: locale, body: strings.Join(words, "\n") + "\n"}, 200, rows.Err()
}

// exportAllDictionaryWords writes every locale as a locale,word CSV, the
// format the import dialog reads back.
func (api *dictionaryAPI) exportAllDictionaryWords(r *http.Request, d dictionaryRecord) (any, int, error) {
	rows, err := api.pool.Query(r.Context(), `select locale, word from spellcheck_word_library_words where library_id=$1 order by locale, word`, d.ID)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var body strings.Builder
	writer := csv.NewWriter(&body)
	if err := writer.Write([]string{"locale", "word"}); err != nil {
		return nil, 0, err
	}
	for rows.Next() {
		var locale, word string
		if err := rows.Scan(&locale, &word); err != nil {
			return nil, 0, err
		}
		if err := writer.Write([]string{locale, word}); err != nil {
			return nil, 0, err
		}
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, 0, err
	}
	return dictionaryExport{body: body.String(), csv: true, filename: dictionaryFileName(d) + ".csv"}, 200, nil
}

// dictionaryFileName is the dictionary name as a lowercase ASCII slug, or its ID
// when the name has no ASCII letters or digits.
func dictionaryFileName(d dictionaryRecord) string {
	var slug strings.Builder
	dash := false
	for _, char := range strings.ToLower(d.Name) {
		if (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') {
			slug.WriteRune(char)
			dash = false
		} else if slug.Len() > 0 && !dash {
			slug.WriteByte('-')
			dash = true
		}
		if slug.Len() >= 80 {
			break
		}
	}
	name := strings.Trim(slug.String(), "-")
	if name == "" {
		return d.ID
	}
	return name
}

// dictionaryWordSorts maps the words list sort parameter to an ORDER BY.
// An unknown value uses the default, so older clients keep working.
var dictionaryWordSorts = map[string]string{
	"az":     "w.locale,w.word",
	"za":     "w.locale,w.word desc",
	"newest": "w.created_at desc,w.id desc",
	"oldest": "w.created_at,w.id",
}

// dictionaryWordQuery folds a search query the way words are stored in word_normalized.
func dictionaryWordQuery(raw string) string {
	query := trimDictionaryInput(raw)
	if runes := []rune(query); len(runes) > dictionaryMaxWordLength {
		query = string(runes[:dictionaryMaxWordLength])
	}
	if !isASCII(query) {
		query = norm.NFC.String(query)
	}
	return englishLowerCaser.String(query)
}

func (api *dictionaryAPI) listDictionaryWords(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	limit, offset, err := dictionaryPage(r, 100, 500)
	if err != nil {
		return nil, 0, err
	}
	locale := ""
	if r.URL.Query().Has("locale") {
		locale, err = dictionaryLocale(r.URL.Query().Get("locale"))
		if err != nil {
			return nil, 0, err
		}
	}
	query := dictionaryWordQuery(r.URL.Query().Get("q"))
	order, ok := dictionaryWordSorts[r.URL.Query().Get("sort")]
	if !ok {
		order = dictionaryWordSorts["az"]
	}
	where := `w.library_id=$1 and ($2='' or w.locale=$2) and ($3='' or strpos(w.word_normalized,$3)>0)`
	rows, err := api.pool.Query(r.Context(), `select `+dictionaryWordSelect+` from spellcheck_word_library_words w left join users u on u.id=w.created_by_user_id where `+where+` order by `+order+` limit $4 offset $5`, d.ID, locale, query, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	words := []dictionaryWordRecord{}
	for rows.Next() {
		word, err := scanDictionaryWord(rows)
		if err != nil {
			rows.Close()
			return nil, 0, err
		}
		words = append(words, word)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	var total int
	err = api.pool.QueryRow(r.Context(), `select count(*) from spellcheck_word_library_words w where `+where, d.ID, locale, query).Scan(&total)
	return map[string]any{"words": words, "total": total}, 200, err
}

// patchDictionaryWord turns Match case on or off for one word.
func (api *dictionaryAPI) patchDictionaryWord(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	ctx := r.Context()
	wordID := r.PathValue("wordId")
	if !validDictionaryID(wordID) {
		return nil, 0, missingDictionary()
	}
	var payload dictionaryWordPatchPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	if payload.MatchCase == nil {
		return nil, 0, invalidDictionary()
	}
	var word dictionaryWordRecord
	changed := false
	err := api.withDictionaryWords(ctx, actor, d.ID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `update spellcheck_word_library_words set match_case=$3 where id=$1 and library_id=$2 and match_case<>$3`, wordID, d.ID, *payload.MatchCase)
		if err != nil {
			return err
		}
		changed = tag.RowsAffected() > 0
		word, err = scanDictionaryWord(tx.QueryRow(ctx, `select `+dictionaryWordSelect+` from spellcheck_word_library_words w left join users u on u.id=w.created_by_user_id where w.id=$1 and w.library_id=$2`, wordID, d.ID))
		if errors.Is(err, pgx.ErrNoRows) {
			return missingDictionary()
		}
		if err != nil || !changed {
			return err
		}
		return bumpDictionary(ctx, tx, d.ID)
	})
	if err != nil {
		return nil, 0, err
	}
	if changed {
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_word_match_case_changed",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"locale":     word.Locale,
				"matchCase":  word.MatchCase,
				"resourceId": d.ID,
				"word":       word.Word,
			},
			TargetID:   d.ID,
			TargetKind: "dictionary",
		})
	}
	return map[string]any{"word": word}, 200, nil
}

func (api *dictionaryAPI) deleteDictionaryWord(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	wordID := r.PathValue("wordId")
	if !validDictionaryID(wordID) {
		return nil, 0, missingDictionary()
	}
	var locale, word string
	err := api.withDictionaryWords(r.Context(), actor, d.ID, func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `delete from spellcheck_word_library_words where id=$1 and library_id=$2 returning locale, word`, wordID, d.ID).Scan(&locale, &word)
		if errors.Is(err, pgx.ErrNoRows) {
			return missingDictionary()
		}
		if err != nil {
			return err
		}
		return bumpDictionary(r.Context(), tx, d.ID)
	})
	if err != nil {
		return nil, 204, err
	}
	api.publishDictionaryWords(r.Context(), actor, d, "dictionary_words_removed", locale, []string{word}, 1)
	return nil, 204, nil
}

// publishDictionaryWords records words added to or removed from one locale,
// naming the first few.
func (api *dictionaryAPI) publishDictionaryWords(ctx context.Context, actor dictionaryActor, d dictionaryRecord, eventType, locale string, words []string, count int) {
	if count == 0 {
		return
	}
	if len(words) > dictionaryEventWords {
		words = words[:dictionaryEventWords]
	}
	api.publishActivity(ctx, activityLogEventInput{
		ActorUserID:    actor.userID,
		EventType:      eventType,
		OrganizationID: actor.organizationID,
		Payload: map[string]any{
			"itemCount":  count,
			"locale":     locale,
			"resourceId": d.ID,
			"words":      words,
		},
		TargetID:   d.ID,
		TargetKind: "dictionary",
	})
}

func (api *dictionaryAPI) createDictionaryWord(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	return api.writeDictionaryWords(r, actor, d, false)
}

func (api *dictionaryAPI) importDictionaryWords(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	return api.writeDictionaryWords(r, actor, d, true)
}

func (api *dictionaryAPI) writeDictionaryWords(r *http.Request, actor dictionaryActor, d dictionaryRecord, importing bool) (any, int, error) {
	ctx := r.Context()
	var payload dictionaryWordPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	locale, err := dictionaryLocale(payload.Locale)
	if err != nil {
		return nil, 0, err
	}
	if importing {
		if payload.Content == "" || utf16Length(payload.Content) > 1000000 {
			return nil, 0, invalidDictionary()
		}
		if payload.Origin == "" {
			payload.Origin = "file"
		}
		if (payload.Origin != "file" && payload.Origin != "paste") || utf16Length(payload.FileName) > 255 {
			return nil, 0, invalidDictionary()
		}
		return api.importDictionaryLines(ctx, actor, d, locale, payload)
	}
	word, ok := normalizeDictionaryWord(payload.Word)
	if !ok || utf16Length(word.word) > dictionaryMaxWordLength {
		return nil, 0, invalidDictionary()
	}
	var created dictionaryWordRecord
	err = api.withDictionaryWords(ctx, actor, d.ID, func(tx pgx.Tx) error {
		count, err := dictionaryCount(ctx, tx, d.ID)
		if err != nil {
			return err
		}
		if count >= dictionaryMaxWords {
			return invalidDictionary()
		}
		created, err = scanDictionaryWord(tx.QueryRow(ctx, `with w as (insert into spellcheck_word_library_words (library_id,locale,word,word_normalized,created_by_user_id,match_case) values ($1,$2,$3,$4,$5,$6) returning *) select `+dictionaryWordSelect+` from w left join users u on u.id=w.created_by_user_id`, d.ID, locale, word.word, word.folded, actor.userID, payload.MatchCase))
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				return dictionaryFailure(409, "dictionary_word_exists", "That word is already in this locale")
			}
			return err
		}
		return bumpDictionary(ctx, tx, d.ID)
	})
	if err != nil {
		return nil, 0, err
	}
	api.publishDictionaryWords(ctx, actor, d, "dictionary_words_added", locale, []string{created.Word}, 1)
	return map[string]any{"word": created}, 201, nil
}

// importDictionaryLines adds every new valid line of payload.Content to one
// locale, or with DryRun only reports what it would add.
func (api *dictionaryAPI) importDictionaryLines(ctx context.Context, actor dictionaryActor, d dictionaryRecord, locale string, payload dictionaryWordPayload) (any, int, error) {
	result := dictionaryImportResult{SkippedLines: []dictionarySkippedLine{}}
	lines := parseDictionaryLines(payload.Content, &result)
	source := "import"
	if payload.Origin == "paste" {
		source = "manual"
	}
	novel := []string{}
	err := api.withDictionaryWords(ctx, actor, d.ID, func(tx pgx.Tx) error {
		count, err := dictionaryCount(ctx, tx, d.ID)
		if err != nil {
			return err
		}
		existing := map[string]bool{}
		rows, err := tx.Query(ctx, `select word_normalized from spellcheck_word_library_words where library_id=$1 and locale=$2`, d.ID, locale)
		if err != nil {
			return err
		}
		for rows.Next() {
			var folded string
			if err := rows.Scan(&folded); err != nil {
				rows.Close()
				return err
			}
			existing[folded] = true
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		folded := []string{}
		for _, line := range lines {
			switch {
			case existing[line.word.folded]:
				result.Duplicates++
				result.Skipped++
				result.skip(line.line, line.text, dictionarySkipExisting)
			case len(novel) >= dictionaryMaxWords-count:
				result.Skipped++
				result.skip(line.line, line.text, dictionarySkipLimit)
			default:
				novel = append(novel, line.word.word)
				folded = append(folded, line.word.folded)
			}
		}
		if payload.DryRun || len(novel) == 0 {
			result.Imported = len(novel)
			return nil
		}
		tag, err := tx.Exec(ctx, `insert into spellcheck_word_library_words (library_id,locale,word,word_normalized,source,created_by_user_id,match_case) select $1,$2,w.word,w.folded,$3,$4,$7 from unnest($5::text[],$6::text[]) as w(word,folded) on conflict do nothing`, d.ID, locale, source, actor.userID, novel, folded, payload.MatchCase)
		if err != nil {
			return err
		}
		result.Imported = int(tag.RowsAffected())
		result.Skipped += len(novel) - result.Imported
		if result.Imported > 0 {
			return bumpDictionary(ctx, tx, d.ID)
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	sort.SliceStable(result.SkippedLines, func(i, j int) bool { return result.SkippedLines[i].Line < result.SkippedLines[j].Line })
	if payload.DryRun {
		return map[string]any{"import": result}, 200, nil
	}
	if payload.Origin == "paste" {
		api.publishDictionaryWords(ctx, actor, d, "dictionary_words_added", locale, novel, result.Imported)
	} else {
		eventPayload := map[string]any{
			"itemCount":    result.Imported,
			"locale":       locale,
			"origin":       payload.Origin,
			"resourceId":   d.ID,
			"skippedCount": result.Skipped + result.repeated + result.Invalid,
		}
		if name := trimDictionaryInput(payload.FileName); name != "" {
			eventPayload["fileName"] = name
		}
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_imported",
			OrganizationID: actor.organizationID,
			Payload:        eventPayload,
			TargetID:       d.ID,
			TargetKind:     "dictionary",
		})
	}
	return map[string]any{"import": result}, 200, nil
}

// BOLT OPTIMIZATION: Check if string is simple ASCII with no JSON special characters
// or HTML characters (<, >, &) that require escaping by Go's json.Marshal.
func isSimpleASCIIJSON(s string) bool {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c < 0x20 || c > 0x7e || c == '"' || c == '\\' || c == '<' || c == '>' || c == '&' {
			return false
		}
	}
	return true
}

// capDictionaryWords keeps the words that fit the count and size limits. A
// case-sensitive word counts twice, because a response or request that carries
// the words lists it in both words and caseSensitiveWords.
func capDictionaryWords(words []string, caseSensitive map[string]struct{}) []string {
	// BOLT OPTIMIZATION: Pre-allocate result slice capacity up to max resolved words.
	result := make([]string, 0, min(len(words), dictionaryMaxResolvedWords))
	bytes := 2
	for _, word := range words {
		var extra int
		// BOLT OPTIMIZATION: Use zero-allocation length calculation for simple ASCII words
		// instead of invoking json.Marshal for thousands of dictionary entries.
		if isSimpleASCIIJSON(word) {
			extra = len(word) + 2
		} else {
			encoded, err := json.Marshal(word)
			if err != nil {
				break
			}
			extra = len(encoded)
		}
		if len(result) > 0 {
			extra++
		}
		if _, ok := caseSensitive[word]; ok {
			extra *= 2
		}
		if len(result) >= dictionaryMaxResolvedWords || bytes+extra > dictionaryMaxResolvedBytes {
			break
		}
		result = append(result, word)
		bytes += extra
	}
	return result
}

func isDictionaryTrimRune(r rune) bool {
	if r <= ' ' {
		return r == ' ' || (r >= '\t' && r <= '\r')
	}
	switch r {
	case '\u00a0', '\u1680', '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005', '\u2006', '\u2007', '\u2008', '\u2009', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff':
		return true
	}
	return false
}

// Match JavaScript String.trim, including the BOM commonly found in word files.
func trimDictionaryInput(value string) string {
	if value == "" {
		return ""
	}
	// BOLT OPTIMIZATION: ASCII fast path to avoid TrimFunc when bounds are non-whitespace.
	if value[0] > ' ' && value[0] < utf8.RuneSelf && value[len(value)-1] > ' ' && value[len(value)-1] < utf8.RuneSelf {
		return value
	}
	// BOLT OPTIMIZATION: Use top-level function to avoid closure allocation and strings.ContainsRune.
	return strings.TrimFunc(value, isDictionaryTrimRune)
}

type dictionaryBulkPayload struct {
	Action  string   `json:"action"`
	WordIDs []string `json:"wordIds"`
	Locale  string   `json:"locale"`
}

// bulkDictionaryWords deletes words, or moves them to another locale. A word
// whose spelling the target locale already has stays where it is.
func (api *dictionaryAPI) bulkDictionaryWords(r *http.Request, actor dictionaryActor, d dictionaryRecord) (any, int, error) {
	ctx := r.Context()
	var payload dictionaryBulkPayload
	if err := readDictionaryBody(r, &payload); err != nil {
		return nil, 0, err
	}
	if len(payload.WordIDs) == 0 || len(payload.WordIDs) > dictionaryMaxBulkWords {
		return nil, 0, invalidDictionary()
	}
	ids := make([]string, 0, len(payload.WordIDs))
	unique := map[string]bool{}
	for _, id := range payload.WordIDs {
		if !validDictionaryID(id) {
			return nil, 0, invalidDictionary()
		}
		if !unique[id] {
			unique[id] = true
			ids = append(ids, id)
		}
	}
	switch payload.Action {
	case "delete":
		return api.bulkDeleteDictionaryWords(ctx, actor, d, ids)
	case "move":
		locale, err := dictionaryLocale(payload.Locale)
		if err != nil {
			return nil, 0, err
		}
		return api.bulkMoveDictionaryWords(ctx, actor, d, ids, locale)
	}
	return nil, 0, invalidDictionary()
}

func (api *dictionaryAPI) bulkDeleteDictionaryWords(ctx context.Context, actor dictionaryActor, d dictionaryRecord, ids []string) (any, int, error) {
	removed := map[string][]string{}
	locales := []string{}
	deleted := 0
	err := api.withDictionaryWords(ctx, actor, d.ID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `delete from spellcheck_word_library_words where library_id=$1 and id=any($2::uuid[]) returning locale, word`, d.ID, ids)
		if err != nil {
			return err
		}
		for rows.Next() {
			var locale, word string
			if err := rows.Scan(&locale, &word); err != nil {
				rows.Close()
				return err
			}
			if _, ok := removed[locale]; !ok {
				locales = append(locales, locale)
			}
			removed[locale] = append(removed[locale], word)
			deleted++
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		if deleted > 0 {
			return bumpDictionary(ctx, tx, d.ID)
		}
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	sort.Strings(locales)
	for _, locale := range locales {
		words := removed[locale]
		sort.Strings(words)
		api.publishDictionaryWords(ctx, actor, d, "dictionary_words_removed", locale, words, len(words))
	}
	return map[string]any{"deleted": deleted}, 200, nil
}

func (api *dictionaryAPI) bulkMoveDictionaryWords(ctx context.Context, actor dictionaryActor, d dictionaryRecord, ids []string, locale string) (any, int, error) {
	moved, skipped := 0, 0
	fromLocales := []string{}
	err := api.withDictionaryWords(ctx, actor, d.ID, func(tx pgx.Tx) error {
		taken := map[string]bool{}
		rows, err := tx.Query(ctx, `select word_normalized from spellcheck_word_library_words where library_id=$1 and locale=$2`, d.ID, locale)
		if err != nil {
			return err
		}
		for rows.Next() {
			var folded string
			if err := rows.Scan(&folded); err != nil {
				rows.Close()
				return err
			}
			taken[folded] = true
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		rows, err = tx.Query(ctx, `select id, locale, word_normalized from spellcheck_word_library_words where library_id=$1 and id=any($2::uuid[]) and locale<>$3 order by locale, word`, d.ID, ids, locale)
		if err != nil {
			return err
		}
		move := []string{}
		from := map[string]bool{}
		found := 0
		for rows.Next() {
			var id, wordLocale, folded string
			if err := rows.Scan(&id, &wordLocale, &folded); err != nil {
				rows.Close()
				return err
			}
			found++
			if taken[folded] {
				continue
			}
			taken[folded] = true
			move = append(move, id)
			if !from[wordLocale] {
				from[wordLocale] = true
				fromLocales = append(fromLocales, wordLocale)
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		// Words already in the target locale are left where they are too.
		var already int
		if err := tx.QueryRow(ctx, `select count(*) from spellcheck_word_library_words where library_id=$1 and id=any($2::uuid[]) and locale=$3`, d.ID, ids, locale).Scan(&already); err != nil {
			return err
		}
		skipped = found - len(move) + already
		if len(move) == 0 {
			return nil
		}
		tag, err := tx.Exec(ctx, `update spellcheck_word_library_words set locale=$3 where library_id=$1 and id=any($2::uuid[])`, d.ID, move, locale)
		if err != nil {
			return err
		}
		moved = int(tag.RowsAffected())
		return bumpDictionary(ctx, tx, d.ID)
	})
	if err != nil {
		return nil, 0, err
	}
	if moved > 0 {
		sort.Strings(fromLocales)
		api.publishActivity(ctx, activityLogEventInput{
			ActorUserID:    actor.userID,
			EventType:      "dictionary_words_moved",
			OrganizationID: actor.organizationID,
			Payload: map[string]any{
				"fromLocales": fromLocales,
				"itemCount":   moved,
				"locale":      locale,
				"resourceId":  d.ID,
			},
			TargetID:   d.ID,
			TargetKind: "dictionary",
		})
	}
	return map[string]any{"moved": moved, "skipped": skipped}, 200, nil
}
