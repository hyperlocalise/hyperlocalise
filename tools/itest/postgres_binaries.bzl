"""Downloads prebuilt PostgreSQL binaries for integration tests.

The binaries are zonky's embedded-postgres builds from Maven Central: relocatable,
with the contrib extensions the migrations need (pg_trgm, btree_gin). Each jar
holds one .txz archive, so a plain http_archive cannot unpack it.
"""

_VERSION = "18.7.0"

# (os, arch) -> (zonky platform, sha256 of the jar)
_PLATFORMS = {
    ("linux", "amd64"): ("linux-amd64", "10a1954a80519c634b59a9c452c3a4c5ea24c409fa0a65ba28b76f36157edecc"),
    ("linux", "arm64"): ("linux-arm64v8", "762b7e43792918748e1e19c027f3ea2b294e8574c58a110faeef0e239affac0f"),
    ("darwin", "amd64"): ("darwin-amd64", "b30057b89dcf6d9c45b22d1f9acddd1a0c8999193d00e7fad8058b6863c6620b"),
    ("darwin", "arm64"): ("darwin-arm64v8", "42b3812af4fd991ba3b06378590069b082a5912c77ee35b54b25800fcfc52af1"),
}

_BUILD = """\
filegroup(
    name = "postgres",
    srcs = glob(["bin/**", "lib/**", "share/**"]),
    visibility = ["//visibility:public"],
)

exports_files(["bin/postgres"])
"""

def _host_platform(rctx):
    os = rctx.os.name.lower()
    if os.startswith("mac"):
        os = "darwin"
    arch = rctx.os.arch
    if arch in ("x86_64", "amd64"):
        arch = "amd64"
    elif arch in ("aarch64", "arm64"):
        arch = "arm64"
    return os, arch

def _postgres_binaries_impl(rctx):
    os, arch = _host_platform(rctx)
    if (os, arch) not in _PLATFORMS:
        fail("No PostgreSQL binaries for %s/%s" % (os, arch))
    platform, sha256 = _PLATFORMS[(os, arch)]
    name = "embedded-postgres-binaries-%s" % platform
    rctx.download_and_extract(
        url = "https://repo1.maven.org/maven2/io/zonky/test/postgres/%s/%s/%s-%s.jar" % (name, _VERSION, name, _VERSION),
        sha256 = sha256,
        type = "zip",
        output = "jar",
    )
    archives = [f for f in rctx.path("jar").readdir() if f.basename.endswith(".txz")]
    if len(archives) != 1:
        fail("expected one .txz in the %s jar, found %d" % (name, len(archives)))
    rctx.extract(archives[0], type = "tar.xz")
    rctx.delete("jar")
    rctx.file("BUILD.bazel", _BUILD)

postgres_binaries = repository_rule(
    implementation = _postgres_binaries_impl,
    doc = "PostgreSQL %s binaries for the host platform." % _VERSION,
)
