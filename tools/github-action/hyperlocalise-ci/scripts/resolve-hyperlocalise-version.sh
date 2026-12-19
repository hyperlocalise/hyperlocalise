#!/usr/bin/env bash
set -euo pipefail

requested="${1:-latest}"
config_path="${2:-i18n.yml}"
working_directory="${3:-.}"
# The resolver's Go source lives four levels above this script. Find it from
# here rather than GITHUB_ACTION_PATH, which is a subfolder for ./install.
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_root="$(cd "${script_dir}/../../../.." && pwd)"

if [[ "${requested}" != "config" ]]; then
  printf '%s\n' "${requested}"
  exit 0
fi

if ! command -v go >/dev/null 2>&1; then
  echo "Failed to resolve Hyperlocalise version from config: Go is required when hyperlocalise-version is set to config." >&2
  exit 1
fi

# Resolve the config against the caller's directory before moving into the
# resolver source, so relative paths keep pointing at the caller's checkout.
if [[ "${config_path}" != /* ]]; then
  if [[ "${working_directory}" != /* ]]; then
    working_directory="${PWD}/${working_directory}"
  fi
  config_path="${working_directory}/${config_path}"
fi

(
  cd "${source_root}"
  go run ./tools/github-action/hyperlocalise-ci/cmd/resolve-config-version "${requested}" "${config_path}" .
)
