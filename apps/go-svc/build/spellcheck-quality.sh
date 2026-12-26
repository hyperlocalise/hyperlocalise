#!/usr/bin/env bash
# Measures spell check on published translations. Run it by hand before and
# after changing a dictionary or a spell check rule:
#
#   make spellcheck-quality           compare with the saved results
#   make spellcheck-quality UPDATE=1  save the new results
#   make bench-spellcheck             time the same checks in a QA scan (needs hunspell)
#   make check-qa-validate-findings   compare the qa-validate Lambda's checks with "hl validate"
#                                     (needs hunspell)
#
# Needs libhunspell-dev and pkg-config. Downloads are kept in the cache folder.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
CACHE="${SPELLCHECK_QUALITY_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hyperlocalise-spellcheck-quality}"

# Open source translations, read as data and never installed.
HOME_ASSISTANT_URL="https://files.pythonhosted.org/packages/9d/64/08c95c32215f533dedbc70c14fac2571620ad55ff53695a1d062c7b136ac/home_assistant_frontend-20260128.6-py3-none-any.whl"
HOME_ASSISTANT_SHA256="1fd307078b9584a7cfa3dce2e57443975223c9458a797af795253c3c4726ffbb"
DJANGO_URL="https://files.pythonhosted.org/packages/5e/fa/9d178231a76bcfbf70335e39dabdb7ab78ab31ed8b88592c2e984fc7f506/django-6.1.4-py3-none-any.whl"
DJANGO_SHA256="941282c664a01ab88c5d895c53ddcd30bb171df880a8f21cae526823ee6ce57b"

mkdir -p "$CACHE"

fetch() {
    local url="$1" sha="$2" dest="$3"
    if ! echo "${sha}  ${dest}" | sha256sum -c --status - 2>/dev/null; then
        echo "spellcheck-quality: downloading $(basename "$url")"
        curl -fsSL -o "$dest" "$url"
        echo "${sha}  ${dest}" | sha256sum -c --quiet -
    fi
}

fetch "$HOME_ASSISTANT_URL" "$HOME_ASSISTANT_SHA256" "$CACHE/home-assistant.whl"
fetch "$DJANGO_URL" "$DJANGO_SHA256" "$CACHE/django.whl"

# Stage the dictionaries again only when the script or the manifest changed.
fetch_script="$REPO_ROOT/apps/go-svc/build/fetch-dictionaries.sh"
stamp="$(cat "$fetch_script" "$REPO_ROOT/internal/i18n/spellcheck/DICTIONARIES.md" | sha256sum)"
if [ "$(cat "$CACHE/dictionaries.stamp" 2>/dev/null)" != "$stamp" ]; then
    bash "$fetch_script" "$REPO_ROOT" "$CACHE/dictionaries" "$CACHE/licenses"
    echo "$stamp" >"$CACHE/dictionaries.stamp"
fi

cd "$REPO_ROOT"
if [ -n "${BENCH:-}" ]; then
    command -v hunspell >/dev/null || { echo "spellcheck-quality: the benchmark needs the hunspell command" >&2; exit 1; }
    SPELLCHECK_QUALITY_DIR="$CACHE" CGO_ENABLED=1 \
        go test -tags cgo_hunspell -run '^$' -bench '^BenchmarkSpellcheck' -benchtime=1x -count=3 -timeout=30m ./apps/go-svc
    exit
fi
if [ -n "${COMPARE:-}" ]; then
    command -v hunspell >/dev/null || { echo "spellcheck-quality: the comparison needs the hunspell command" >&2; exit 1; }
    SPELLCHECK_QUALITY_DIR="$CACHE" CGO_ENABLED=1 \
        go test -tags cgo_hunspell -count=1 -v -run '^TestLoadedDictionariesFindWhatTheHunspellCommandFinds$' ./apps/go-svc
    exit
fi
SPELLCHECK_QUALITY_DIR="$CACHE" SPELLCHECK_QUALITY_UPDATE="${UPDATE:-}" CGO_ENABLED=1 \
    go test -tags cgo_hunspell -count=1 -v -run '^TestSpellcheckQuality$' ./apps/go-svc |
    grep -vE '^ *(=== |--- PASS|PASS)'
