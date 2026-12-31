package joblifecycle

// UniqueLocales drops repeated locales, keeping the first of each.
func UniqueLocales(locales []string) []string {
	seen := map[string]bool{}
	unique := []string{}
	for _, locale := range locales {
		if !seen[locale] {
			seen[locale] = true
			unique = append(unique, locale)
		}
	}
	return unique
}
