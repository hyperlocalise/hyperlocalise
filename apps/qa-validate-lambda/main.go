// Command qa-validate-lambda runs the rule checks of a QA scan page: format, placeholders, length,
// glossary and spelling. It is the check of `hl validate`, built from the deployed commit, so a new
// check reaches scans without a CLI release. The web app invokes it synchronously. It reads only
// its request, and needs no database.
package main

import (
	"os"
	"path/filepath"

	"github.com/aws/aws-lambda-go/lambda"
	"github.com/hyperlocalise/hyperlocalise/internal/servicelog/lambdalog"
)

// dictionaryDir is where the deployment package holds the dictionaries (see
// apps/qa-validate-lambda/build/package.sh).
func dictionaryDir() string {
	if dir := os.Getenv("HUNSPELL_DICT_DIR"); dir != "" {
		return dir
	}
	return filepath.Join(os.Getenv("LAMBDA_TASK_ROOT"), "hunspell")
}

func main() {
	logger := lambdalog.Setup("qa-validate-lambda")
	speller, err := openSpeller(dictionaryDir())
	if err != nil {
		lambdalog.Fatal("open_dictionaries", err)
	}
	// Findings often hold markup: leave < > & unescaped so responses stay within 6 MB.
	lambda.StartWithOptions((&qaValidateHandler{logger: logger, speller: speller}).Handle, lambda.WithSetEscapeHTML(false))
}
