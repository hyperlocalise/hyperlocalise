# Hyperlocalise yaml.v3 Fork

This directory is an in-repository fork of:

`gopkg.in/yaml.v3 v3.0.1`

The root `go.mod` uses a local `replace` directive so Hyperlocalise builds against this copy instead of the upstream module cache. Keep local patches small and document behavior changes here. The upstream tests are left out, because they need `gopkg.in/check.v1`.

## Local Patches

- `yaml_emitter_emit` in `emitterc.go` reuses the space of events it has already written. Upstream keeps a slot for every event until the document is finished, which doubled the memory needed to write a large file. The output is unchanged. `go.yaml.in/yaml/v3 v3.0.6` has the same problem.
- `resolve` in `resolve.go` keeps a negative binary or octal number that does not fit an `int` as an `int64`, as it does for other numbers. Upstream cut it short on 32-bit systems.
- Decoding a float into an integer in `decode.go` refuses numbers outside the `int64` range. Upstream accepted 2^63 and anything below the smallest `int64`, and stored a wrong number.
