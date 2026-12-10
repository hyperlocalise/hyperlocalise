package runsvc

import (
	"errors"
	"fmt"
	"os"

	"github.com/hyperlocalise/hyperlocalise/internal/i18n/translationfileparser"
)

func marshalJSONTarget(path string, template []byte, values map[string]string, pruneKeys map[string]struct{}) ([]byte, error) {
	content, err := translationfileparser.MarshalJSONTarget(path, template, values, pruneKeys)
	if err != nil {
		return nil, fmt.Errorf("flush outputs: %w", err)
	}
	return content, nil
}

func (s *Service) marshalJSONTargetWithFallback(path, sourcePath string, values map[string]string, pruneKeys map[string]struct{}) ([]byte, error) {
	// Lottie targets are localized copies of the source animation, so always rebuild
	// from the source to carry over non-text animation changes.
	if sourceTemplate, srcErr := s.readProjectFile(sourcePath); srcErr == nil && translationfileparser.IsLottieJSON(sourceTemplate) {
		return marshalJSONTarget(path, sourceTemplate, values, pruneKeys)
	}

	targetTemplate, err := s.readProjectFile(path)
	if err == nil {
		content, marshalErr := marshalJSONTarget(path, targetTemplate, values, pruneKeys)
		if marshalErr == nil {
			return content, nil
		}

		sourceTemplate, srcErr := s.readProjectFile(sourcePath)
		if srcErr != nil {
			return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, srcErr)
		}
		fallbackContent, fallbackErr := marshalJSONTarget(path, sourceTemplate, values, pruneKeys)
		if fallbackErr == nil {
			return fallbackContent, nil
		}
		return nil, errors.Join(
			marshalErr,
			fmt.Errorf("flush outputs: fallback template %q: %w", sourcePath, fallbackErr),
		)
	}
	if !os.IsNotExist(err) {
		return nil, fmt.Errorf("flush outputs: read target file %q: %w", path, err)
	}

	sourceTemplate, srcErr := s.readProjectFile(sourcePath)
	if srcErr != nil {
		return nil, fmt.Errorf("flush outputs: read template source %q: %w", sourcePath, srcErr)
	}
	return marshalJSONTarget(path, sourceTemplate, values, pruneKeys)
}
