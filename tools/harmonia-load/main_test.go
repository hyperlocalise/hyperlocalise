package main

import (
	"testing"

	"github.com/hyperlocalise/hyperlocalise/internal/harmoniaclient"
	"github.com/stretchr/testify/require"
)

func TestRunWithoutSavedEditsFails(t *testing.T) {
	idle := harmoniaclient.New(harmoniaclient.Options{})
	require.ErrorContains(t, saved([]*harmoniaclient.Client{idle}), "no edit was sent")
}
