"""Go test rules that bring up PostgreSQL and Valkey.

Gazelle emits these in place of go_test where a BUILD file has:

    # gazelle:map_kind go_test go_integration_test //tools/itest:defs.bzl
"""

load("@rules_go//go:def.bzl", "go_test")
load("@rules_itest//:itest.bzl", "service_test")

_SERVICES = [
    Label("//tools/itest:postgres"),
    Label("//tools/itest:migrations"),
    Label("//tools/itest:valkey"),
]

# Same names and shapes as CI and docker-compose, read by apps/go-svc/internal/testenv.
_ENV = {
    "DATABASE_URL": "postgres://hyperlocalise@127.0.0.1:$${@@//tools/itest:postgres}/hyperlocalise?sslmode=disable",
    "VALKEY_URL": "redis://127.0.0.1:$${@@//tools/itest:valkey}",
    # Missing services fail the test instead of skipping it.
    "GO_SVC_INTEGRATION": "1",
}

def go_integration_test(name, tags = [], size = None, timeout = None, **kwargs):
    """A go_test that runs against fresh PostgreSQL and Valkey instances.

    The go_test is tagged manual so `bazel test //...` runs it once, through
    the service_test.

    Args:
      name: the test target name.
      tags: tags for the service_test.
      size: test size for the service_test.
      timeout: test timeout for the service_test.
      **kwargs: go_test attributes.
    """
    go_test(
        name = name + "_without_services",
        tags = tags + ["manual"],
        **kwargs
    )
    service_test(
        name = name,
        test = ":" + name + "_without_services",
        services = _SERVICES,
        env = _ENV,
        tags = tags,
        size = size,
        timeout = timeout,
    )
