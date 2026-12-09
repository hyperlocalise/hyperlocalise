package runsvc

import (
	"path/filepath"
	"slices"
	"strings"
)

// stagedLocaleSep separates a shared-workbook target path from its locale in
// staged map keys. It cannot appear in filesystem paths.
const stagedLocaleSep = "\x00"

func sharedLocaleTargetPath(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".xlsx", ".csv", ".tsv":
		return true
	default:
		return false
	}
}

func stagedOutputKey(targetPath, targetLocale string) string {
	if !sharedLocaleTargetPath(targetPath) {
		return targetPath
	}
	locale := strings.TrimSpace(targetLocale)
	if locale == "" {
		return targetPath
	}
	return targetPath + stagedLocaleSep + locale
}

func stagedOutputPath(key string) string {
	path, _, _ := strings.Cut(key, stagedLocaleSep)
	return path
}

func sharedLocaleIdentitySuffix(targetPath, targetLocale string) string {
	if !sharedLocaleTargetPath(targetPath) {
		return ""
	}
	return strings.TrimSpace(targetLocale)
}

func taskLockIdentity(projectRoot, targetPath, targetLocale, entryKey string) string {
	identity := preferredTaskIdentity(projectRoot, targetPath, entryKey)
	if suffix := sharedLocaleIdentitySuffix(targetPath, targetLocale); suffix != "" {
		return identity + "::" + suffix
	}
	return identity
}

// sharedStagedIndex lists, for each shared-locale workbook, the staged keys that can hold one of
// its locales. A workbook flush then looks up its few locales instead of walking every staged
// output, which made each flush cost O(staged outputs). Every key a run can stage comes from its
// tasks or from the outputs it started with, so the index is complete from the start.
type sharedStagedIndex map[string][]string

func buildSharedStagedIndex(staged map[string]stagedOutput, tasks []Task) sharedStagedIndex {
	index := sharedStagedIndex{}
	seen := map[string]struct{}{}
	add := func(key string) {
		path, _, ok := strings.Cut(key, stagedLocaleSep)
		if !ok {
			return
		}
		if _, dup := seen[key]; dup {
			return
		}
		seen[key] = struct{}{}
		index[path] = append(index[path], key)
	}
	for key := range staged {
		add(key)
	}
	for _, task := range tasks {
		add(stagedOutputKey(task.TargetPath, task.TargetLocale))
	}
	return index
}

// localeKeys returns the per-locale staged keys of targetPath. With a nil index it scans staged.
func (index sharedStagedIndex) localeKeys(staged map[string]stagedOutput, targetPath string) []string {
	if !sharedLocaleTargetPath(targetPath) {
		return nil
	}
	if index != nil {
		return index[targetPath]
	}
	prefix := targetPath + stagedLocaleSep
	var keys []string
	for key := range staged {
		if strings.HasPrefix(key, prefix) {
			keys = append(keys, key)
		}
	}
	return keys
}

func snapshotStagedOutputsForPath(staged map[string]stagedOutput, index sharedStagedIndex, targetPath string) []stagedOutput {
	outputs := make([]stagedOutput, 0)
	if output, ok := staged[targetPath]; ok {
		outputs = append(outputs, output)
	}
	// Only shared-locale workbooks get per-locale keys (see stagedOutputKey).
	prefix := targetPath + stagedLocaleSep
	for _, key := range index.localeKeys(staged, targetPath) {
		output, ok := staged[key]
		if !ok {
			continue
		}
		if strings.TrimSpace(output.targetLocale) == "" {
			output.targetLocale = strings.TrimPrefix(key, prefix)
		}
		outputs = append(outputs, output)
	}
	slices.SortFunc(outputs, func(a, b stagedOutput) int {
		return strings.Compare(a.targetLocale, b.targetLocale)
	})
	return outputs
}

func deleteStagedOutputsForPath(staged map[string]stagedOutput, index sharedStagedIndex, targetPath string) {
	delete(staged, targetPath)
	for _, key := range index.localeKeys(staged, targetPath) {
		delete(staged, key)
	}
}

func groupedStagedOutputPaths(staged map[string]stagedOutput) map[string][]stagedOutput {
	grouped := make(map[string][]stagedOutput, len(staged))
	for key, output := range staged {
		path := stagedOutputPath(key)
		if strings.TrimSpace(output.targetLocale) == "" {
			if _, locale, ok := strings.Cut(key, stagedLocaleSep); ok {
				output.targetLocale = locale
			}
		}
		grouped[path] = append(grouped[path], output)
	}
	for path, outputs := range grouped {
		slices.SortFunc(outputs, func(a, b stagedOutput) int {
			return strings.Compare(a.targetLocale, b.targetLocale)
		})
		grouped[path] = outputs
	}
	return grouped
}
