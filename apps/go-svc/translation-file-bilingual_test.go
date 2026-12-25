package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

const bilingualTradosFile = `<?xml version="1.0" encoding="utf-8"?><xliff xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0" xmlns="urn:oasis:names:tc:xliff:document:1.2" version="1.2"><file source-language="en-US" target-language="fr-FR"><body><trans-unit id="a"><source>One. Two. Three.</source><seg-source><mrk mtype="seg" mid="1">One.</mrk> <mrk mtype="seg" mid="2">Two.</mrk> <mrk mtype="seg" mid="3">Three.</mrk></seg-source><target><mrk mtype="seg" mid="1">Un.</mrk> <mrk mtype="seg" mid="2">Deux.</mrk> <mrk mtype="seg" mid="3"/></target><sdl:seg-defs><sdl:seg id="1" conf="Translated" locked="true"/><sdl:seg id="2" conf="Draft"/><sdl:seg id="3"/></sdl:seg-defs></trans-unit></body></file></xliff>`

func TestExtractTranslationFileReportsTradosTranslations(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileExtract(t, mux, token, []byte(bilingualTradosFile), translationFileExtractRequest{SourcePath: "a.sdlxliff"})

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	entries := decodeExtractedEntries(t, rec)
	require.Len(t, entries, 3)
	var body struct {
		Bilingual json.RawMessage `json:"bilingual"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.JSONEq(t, `{"sourceLocale":"en-US","targetLocale":"fr-FR","segments":[
		{"key":"a#segment=1","target":"Un.","confirmed":true,"locked":true},
		{"key":"a#segment=2","target":"Deux.","confirmed":false,"locked":false}
	]}`, string(body.Bilingual))
}

func TestExtractTranslationFileExplainsAnUnsegmentedTradosFile(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)
	source := `<xliff xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0" xmlns="urn:oasis:names:tc:xliff:document:1.2" version="1.2"><file source-language="en-US"><body><trans-unit id="a"><source>One.</source></trans-unit></body></file></xliff>`

	rec := postTranslationFileExtract(t, mux, token, []byte(source), translationFileExtractRequest{SourcePath: "a.sdlxliff"})

	require.Equal(t, http.StatusUnprocessableEntity, rec.Code)
	require.Contains(t, rec.Body.String(), `"file_not_segmented"`)
}

func TestRenderTranslationFileWritesTradosStatuses(t *testing.T) {
	mux, token := newTranslationFileRenderMux(t)

	rec := postTranslationFileRender(t, mux, token, translationFileRenderParts{
		source: []byte(bilingualTradosFile),
		request: translationFileRenderRequest{
			SourcePath: "a.sdlxliff", SourceLocale: "en", TargetLocale: "fr",
			Values:       map[string]string{"a#segment=1": "Une.", "a#segment=2": "Deux !", "a#segment=3": "Trois."},
			ApprovedKeys: []string{"a#segment=3"},
		},
	})

	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	written := rec.Body.String()
	require.Contains(t, written, `mid="1">Un.</mrk>`, "a locked segment stays")
	require.Contains(t, written, `mid="2">Deux !</mrk>`)
	require.Contains(t, written, `<sdl:seg id="2" conf="Draft" origin="interactive"/>`)
	require.Contains(t, written, `<sdl:seg id="3" conf="Translated" origin="interactive"/>`)
}
