#!/usr/bin/env bash
# Stages the approved Hunspell dictionaries and licence evidence.
# DICTIONARIES.md is the source of truth for supported locales and files.
#
# Usage: fetch-dictionaries.sh <repo-root> <dict-staging-dir> <licence-staging-dir>
#        fetch-dictionaries.sh --normalize-header <dic-file>   (test helper)
set -euo pipefail

# Hunspell reads the first .dic line as the word count (atoi) and loads an
# empty word list when it cannot parse one, which silently flags every word
# in that locale. Strip a leading '#' and surrounding whitespace (some ship
# "#30975"), rewrite the line to a bare integer, and fail when nothing
# numeric remains. Matches parseDicWordCount in
# internal/hunspell/encoding.go. The word list is never modified.
normalize_dic_word_count_header() {
    local file="$1"
    local locale="${2:-}"
    local header stripped digits
    header="$(head -n1 "$file" | sed -e '1s/^\xEF\xBB\xBF//' | tr -d '\r')"
    stripped="${header#"${header%%[![:space:]]*}"}"
    stripped="${stripped#\#}"
    stripped="${stripped#"${stripped%%[![:space:]]*}"}"
    digits="$(printf '%s' "$stripped" | sed -n 's/^\([0-9][0-9]*\).*/\1/p')"
    if [ -z "$digits" ]; then
        if [ -n "$locale" ]; then
            echo "fetch-dictionaries: '$file' has a non-numeric word-count header '$header'; Hunspell would load zero words for $locale" >&2
        else
            echo "fetch-dictionaries: '$file' has a non-numeric word-count header '$header'; Hunspell would load zero words" >&2
        fi
        return 1
    fi
    if [ "$header" = "$digits" ]; then
        return 0
    fi
    echo "fetch-dictionaries: normalizing '$(basename "$file")' word-count header '$header' -> '$digits'"
    local tmp
    tmp="$(mktemp)"
    {
        if [ "$(od -An -tx1 -N3 "$file" | tr -d ' \n')" = "efbbbf" ]; then
            printf '\xEF\xBB\xBF'
        fi
        printf '%s\n' "$digits"
        tail -n +2 "$file"
    } >"$tmp"
    mv "$tmp" "$file"
}

if [ "${1:-}" = "--normalize-header" ]; then
    normalize_dic_word_count_header "${2:?dic file required}"
    exit $?
fi

REPO_ROOT="${1:?repo root required}"
STAGE_DICT="${2:?dictionary staging dir required}"
STAGE_LICENSE="${3:?licence staging dir required}"
MANIFEST="${REPO_ROOT}/internal/i18n/spellcheck/DICTIONARIES.md"

# Commit pins select the upstream snapshots; checksums verify downloaded content.
LIBREOFFICE_COMMIT="79195b017e6d70151337856c59e7d13d311d6630"
LIBREOFFICE_SHA256="52531f63952dd20ab372b88ce38540a25159398015c5bd357fb9bf8a12f8f4b6"
MIMOS_MS_COMMIT="65e552e7216cecab2b497c898a9a7ee1e2e2de11"
MIMOS_MS_AFF_SHA256="4ff67ba40ffbeb7d61e7a0e47f92c978d3495e73a7b3f57b2d5e3b7e7223294b"
MIMOS_MS_DIC_SHA256="99333684ccf14f2db7fe7fafa3103e0a4ae2050b4a0c0729847c0e2b1dce813b"
MIMOS_MS_TXT_SHA256="3b43e0d92a1d2aea2c1016c0b790bbc5570f690842fe2ba28d4fadb0c29e6846"

if [ ! -f "$MANIFEST" ]; then
    echo "fetch-dictionaries: manifest not found at $MANIFEST" >&2
    exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$STAGE_DICT" "$STAGE_LICENSE"

fetch_and_verify() {
    local url="$1" sha="$2" dest="$3"
    # GitHub sometimes answers 503 for a moment, so do not fail the build on the first error.
    curl -fsSL --retry 5 --retry-all-errors --connect-timeout 20 -o "$dest" "$url"
    echo "${sha}  ${dest}" | sha256sum -c -
}

echo "fetch-dictionaries: downloading LibreOffice/dictionaries@${LIBREOFFICE_COMMIT}"
fetch_and_verify \
    "https://github.com/LibreOffice/dictionaries/archive/${LIBREOFFICE_COMMIT}.tar.gz" \
    "$LIBREOFFICE_SHA256" \
    "$WORK/libreoffice.tar.gz"
tar -xzf "$WORK/libreoffice.tar.gz" -C "$WORK"
LIBRE_ROOT="$WORK/dictionaries-${LIBREOFFICE_COMMIT}"

# That repository holds many dictionaries, so fetch only the Malay files. They
# are staged under the names in the manifest.
echo "fetch-dictionaries: downloading titoBouzout/Dictionaries@${MIMOS_MS_COMMIT} Malays"
MS_ROOT="$WORK/mimos-ms"
MS_URL="https://raw.githubusercontent.com/titoBouzout/Dictionaries/${MIMOS_MS_COMMIT}"
mkdir -p "$MS_ROOT"
fetch_and_verify "$MS_URL/Malays.aff" "$MIMOS_MS_AFF_SHA256" "$MS_ROOT/ms_MY.aff"
fetch_and_verify "$MS_URL/Malays.dic" "$MIMOS_MS_DIC_SHA256" "$MS_ROOT/ms_MY.dic"
fetch_and_verify "$MS_URL/Malays.txt" "$MIMOS_MS_TXT_SHA256" "$MS_ROOT/Malays.txt"

# Parse the supported-locales table directly to avoid a duplicate manifest.
rows="$(awk -v libre_commit="$LIBREOFFICE_COMMIT" -v ms_commit="$MIMOS_MS_COMMIT" '
    BEGIN { FS = "|" }
    /^## Supported locales/ { intable = 1; next }
    intable && /^## / { intable = 0 }
    intable && /^\| `/ {
        bcp47 = $2; aff = $3; dic = $4; pinned = $6; evidence = $8
        gsub(/^[ \t]+|[ \t]+$/, "", bcp47); gsub(/`/, "", bcp47)
        gsub(/^[ \t]+|[ \t]+$/, "", aff);   gsub(/`/, "", aff)
        gsub(/^[ \t]+|[ \t]+$/, "", dic);   gsub(/`/, "", dic)
        gsub(/^[ \t]+|[ \t]+$/, "", evidence); gsub(/`/, "", evidence)
        if (pinned ~ ms_commit)         repo = "mimos-ms"
        else if (pinned ~ libre_commit) repo = "libreoffice"
        else                            repo = "unknown"
        print bcp47 "\t" aff "\t" dic "\t" evidence "\t" repo
    }
' "$MANIFEST")"

if [ -z "$rows" ]; then
    echo "fetch-dictionaries: no locale rows parsed from $MANIFEST; manifest format changed?" >&2
    exit 1
fi

# Ensure partial manifest parsing cannot silently omit locales.
declared_count="$(grep -m1 -oE '^## Supported locales \([0-9]+\)' "$MANIFEST" | grep -oE '[0-9]+')"
parsed_count=$(($(wc -l <<<"$rows")))
if [ -z "$declared_count" ]; then
    echo "fetch-dictionaries: could not read declared locale count from '## Supported locales (N)' heading; manifest format changed?" >&2
    exit 1
fi
if [ "$parsed_count" -ne "$declared_count" ]; then
    echo "fetch-dictionaries: parsed ${parsed_count} row(s) but manifest heading declares ${declared_count}; manifest format changed?" >&2
    exit 1
fi

missing=0

while IFS=$'\t' read -r bcp47 aff dic evidence_csv repo; do
    case "$repo" in
        mimos-ms) root="$MS_ROOT" ;;
        libreoffice) root="$LIBRE_ROOT" ;;
        *)
            echo "fetch-dictionaries: unknown repo '$repo' for $bcp47" >&2
            missing=$((missing + 1))
            continue
            ;;
    esac

    aff_src="$(find "$root" -type f -name "$aff")"
    dic_src="$(find "$root" -type f -name "$dic")"

    if [ -z "$aff_src" ] || [ "$(wc -l <<<"$aff_src")" -ne 1 ]; then
        echo "fetch-dictionaries: expected exactly one '$aff' under $root for $bcp47, found: ${aff_src:-none}" >&2
        missing=$((missing + 1))
        continue
    fi
    if [ -z "$dic_src" ] || [ "$(wc -l <<<"$dic_src")" -ne 1 ]; then
        echo "fetch-dictionaries: expected exactly one '$dic' under $root for $bcp47, found: ${dic_src:-none}" >&2
        missing=$((missing + 1))
        continue
    fi

    cp "$aff_src" "$STAGE_DICT/$aff"
    cp "$dic_src" "$STAGE_DICT/$dic"

    if ! normalize_dic_word_count_header "$STAGE_DICT/$dic" "$bcp47"; then
        missing=$((missing + 1))
        continue
    fi

    license_dir="$STAGE_LICENSE/$bcp47"
    mkdir -p "$license_dir"
    IFS=',' read -ra evidence_files <<<"$evidence_csv"
    for raw in "${evidence_files[@]}"; do
        # Strip parenthetical manifest notes from licence evidence paths.
        ev="$(sed -E 's/\([^)]*\)//g' <<<"$raw" | xargs)"
        ev_src="$root/$ev"
        if [ ! -f "$ev_src" ]; then
            echo "fetch-dictionaries: evidence file '$ev' not found at $ev_src for $bcp47" >&2
            missing=$((missing + 1))
            continue
        fi
        cp "$ev_src" "$license_dir/$(basename "$ev")"
    done
done <<<"$rows"

echo "fetch-dictionaries: staged ${parsed_count} locale(s) from manifest"

if [ "$missing" -gt 0 ]; then
    echo "fetch-dictionaries: FAILED - ${missing} manifest-listed file(s) could not be staged" >&2
    exit 1
fi
