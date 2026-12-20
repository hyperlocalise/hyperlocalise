"""go_test with the race detector on.

Gazelle emits it in place of go_test under apps/cli (see apps/cli/BUILD.bazel):
the CLI's run executor is heavily concurrent, and CI ran its tests with -race.
"""

load("@rules_go//go:def.bzl", "go_test")

def go_race_test(name, **kwargs):
    go_test(
        name = name,
        race = "on",
        **kwargs
    )
