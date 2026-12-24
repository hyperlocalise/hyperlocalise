package main

import "github.com/hyperlocalise/hyperlocalise/internal/memoryusage"

// memorySuggestions counts the matches the content editor shows.
var memorySuggestions = memoryusage.NewCounter(backgroundWork, memoryusage.FlushInterval)
