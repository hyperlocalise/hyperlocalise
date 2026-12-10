# syntax=docker/dockerfile:1
#
# Custom Vercel Sandbox image for Hyperlocalise agents.
#
# Built from public ubuntu:26.04 (same foundation as vercel/sandbox/ubuntu) so
# CI can build without VCR credentials. Vercel managed images on
# vcr.vercel.com require auth to pull (401 unauthenticated), so we do not
# FROM vercel/sandbox/universal directly.
#
# Layout mirrors Vercel Sandbox conventions: ubuntu user, HOME=/vercel,
# passwordless sudo. Adds Node 24, ripgrep, Volta, hl, Playwright Chromium, and
# Hunspell with the pinned dictionary set.
#
# Build context is this directory (vercel vcr build docker apps/sandbox-image).
# The dictionary stage runs the same fetch-dictionaries.sh as
# apps/go-svc/Dockerfile.ecs; copies of that script and DICTIONARIES.md live
# here so they are inside the context. Keep those copies identical to the
# canonical files (CI and unit tests compare them).
#
# Build for linux/amd64 (Sandbox requirement), then push to Vercel Container
# Registry. See README.md in this directory.
#
# Build cache layout
# ------------------
# Each pinned tool downloads in its own stage, and each version ARG is declared
# only in the stage that uses it. Bumping one version rebuilds that stage and
# re-copies its output. The apt layers, the other tools and the dictionaries
# stay cached. The final stage copies the tools in with COPY --link, ordered
# from least to most often changed, so hl (bumped most often) comes last.
#
# Version pins: keep in sync with apps/hyperlocalise-web/src/lib/vercel-sandbox-config.ts
# (HYPERLOCALISE_VERSION: apps/hyperlocalise-web/src/lib/translation/sandbox-cli-version.ts).

# Matches MANAGED_BROWSER_RUNTIME_DIR in capture-screenshot.ts (web wiring later).
ARG BROWSER_RUNTIME_DIR=/tmp/hyperlocalise-browser-runtime
# Hunspell's default search path; also exported as DICPATH so `hunspell -d en_US`
# resolves without an absolute path.
ARG HUNSPELL_DICT_DIR=/usr/share/hunspell

# Shared download tooling for the fetch stages.
#
# libarchive-tools provides bsdtar. Ubuntu 26.04 GNU tar returns ENOSYS
# ("Function not implemented") extracting archives under linux/amd64 emulation
# on Docker Desktop, so the stages call bsdtar, and it is linked to
# /usr/local/bin/tar so fetch-dictionaries.sh (shared with go-svc, unchanged)
# uses it too.
FROM ubuntu:26.04 AS fetch-base
ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        findutils \
        gawk \
        libarchive-tools \
    && ln -sfn /usr/bin/bsdtar /usr/local/bin/tar \
    && rm -rf /var/lib/apt/lists/*

# Stage the approved Hunspell dictionaries with the same script the go-svc
# image runs, so both images carry byte-identical dictionaries for the locales
# in internal/i18n/spellcheck/DICTIONARIES.md.
FROM fetch-base AS dictionaries
COPY DICTIONARIES.md /repo/internal/i18n/spellcheck/DICTIONARIES.md
COPY fetch-dictionaries.sh /repo/apps/go-svc/build/fetch-dictionaries.sh
RUN bash /repo/apps/go-svc/build/fetch-dictionaries.sh /repo /dictionaries-staging/hunspell /dictionaries-staging/licenses
# Checksums of what was staged, so the runtime stage can prove the dictionaries
# it ends up with are these and not a distro package's.
RUN cd /dictionaries-staging/hunspell && sha256sum ./*.aff ./*.dic > /dictionaries-staging/SHA256SUMS

# Pinned ripgrep (static musl build), so the version never depends on apt.
FROM fetch-base AS ripgrep
ARG RIPGREP_VERSION=15.2.0
RUN set -eux; \
    curl -fsSL -o /tmp/rg.tar.gz \
      "https://github.com/BurntSushi/ripgrep/releases/download/${RIPGREP_VERSION}/ripgrep-${RIPGREP_VERSION}-x86_64-unknown-linux-musl.tar.gz"; \
    bsdtar -xzf /tmp/rg.tar.gz -C /tmp; \
    install -D -m 0755 \
      "/tmp/ripgrep-${RIPGREP_VERSION}-x86_64-unknown-linux-musl/rg" \
      /out/bin/rg; \
    /out/bin/rg --version | grep -Fq "${RIPGREP_VERSION}"

# Node.js security release for this major (linux/x64), plus pnpm. Laid out as
# a /usr/local prefix (bin/, lib/, include/, share/) to copy straight in.
# Pin the patch. `latest-v24.x` does not change the Dockerfile text, so Docker
# keeps an older Node layer across security releases.
FROM fetch-base AS node
ARG NODE_VERSION=24.23.0
RUN set -eux; \
    tarball="node-v${NODE_VERSION}-linux-x64.tar.xz"; \
    curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" -o /tmp/node-shasums.txt; \
    grep -F " ${tarball}" /tmp/node-shasums.txt > /tmp/node-shasum.txt; \
    curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/${tarball}" -o "/tmp/${tarball}"; \
    (cd /tmp && sha256sum -c /tmp/node-shasum.txt); \
    mkdir -p /opt/node; \
    bsdtar -xJf "/tmp/${tarball}" --strip-components=1 -C /opt/node; \
    rm -f "/tmp/${tarball}" /tmp/node-shasums.txt /tmp/node-shasum.txt; \
    rm -f /opt/node/CHANGELOG.md /opt/node/LICENSE /opt/node/README.md
ENV PATH="/opt/node/bin:${PATH}"
RUN set -eux; \
    npm install -g pnpm@11; \
    npm cache clean --force; \
    node --version; \
    npm --version; \
    pnpm --version

# Playwright package and Chromium build. Path must match
# MANAGED_BROWSER_RUNTIME_DIR in capture-screenshot.ts so first screenshot
# skips npm/browser install.
#
# Also writes the apt packages Chromium needs on this distro to
# /out/playwright-deps.txt. The final stage installs from that file, so its apt
# layer only reruns when a Playwright bump changes the package list.
FROM node AS playwright
ARG PLAYWRIGHT_VERSION=1.65.2
ARG BROWSER_RUNTIME_DIR
RUN set -eux; \
    mkdir -p "${BROWSER_RUNTIME_DIR}" /out; \
    npm --prefix "${BROWSER_RUNTIME_DIR}" init -y >/dev/null; \
    npm --prefix "${BROWSER_RUNTIME_DIR}" install --no-audit --no-fund "playwright@${PLAYWRIGHT_VERSION}"; \
    npm cache clean --force; \
    PLAYWRIGHT_BROWSERS_PATH="${BROWSER_RUNTIME_DIR}/ms-playwright" \
      "${BROWSER_RUNTIME_DIR}/node_modules/.bin/playwright" install chromium; \
    # The dry run simulates `apt-get install`, so it needs package lists. It
    # prints the missing packages one per line, indented by two spaces. The
    # libnss3 check fails the build if that output format ever changes.
    apt-get update; \
    "${BROWSER_RUNTIME_DIR}/node_modules/.bin/playwright" install-deps --dry-run chromium \
      | sed -n 's/^  \([a-z0-9][a-z0-9.+-]*\)$/\1/p' \
      | sort -u > /out/playwright-deps.txt; \
    grep -qx libnss3 /out/playwright-deps.txt; \
    cat /out/playwright-deps.txt

# hyperlocalise CLI release (hl).
FROM fetch-base AS hl
ARG HYPERLOCALISE_VERSION=1.17.0
RUN set -eux; \
    ARCHIVE="hyperlocalise_${HYPERLOCALISE_VERSION}_linux_amd64.tar.gz"; \
    TMP="$(mktemp -d)"; \
    if ! curl -fsSL -o "${TMP}/${ARCHIVE}" \
      "https://github.com/hyperlocalise/hyperlocalise/releases/download/v${HYPERLOCALISE_VERSION}/${ARCHIVE}"; then \
      curl -fsSL -o "${TMP}/${ARCHIVE}" \
        "https://github.com/hyperlocalise/hyperlocalise/releases/download/${HYPERLOCALISE_VERSION}/${ARCHIVE}"; \
    fi; \
    bsdtar -xzf "${TMP}/${ARCHIVE}" -C "${TMP}" hyperlocalise; \
    install -D -m 0755 "${TMP}/hyperlocalise" /out/bin/hyperlocalise; \
    ln -sfn hyperlocalise /out/bin/hl; \
    rm -rf "${TMP}"; \
    /out/bin/hl --help >/dev/null

FROM ubuntu:26.04

USER root
ENV LANG=C.UTF-8
ENV HOME=/root
ARG DEBIAN_FRONTEND=noninteractive
ARG BROWSER_RUNTIME_DIR
ARG HUNSPELL_DICT_DIR

# Sandbox user + sudo (from vercel/sandbox/ubuntu). The COPY --link steps below
# chown by number, so fail here if the ubuntu user is not 1000:1000.
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        git \
        hunspell \
        libarchive-tools \
        libatomic1 \
        sudo \
        tar \
    && rm -rf /var/lib/apt/lists/* \
    && printf '%s\n' \
        'Defaults always_set_home' \
        'Defaults !env_reset' \
        'Defaults !fqdn' \
        'ubuntu ALL=(ALL) NOPASSWD:ALL' \
        > /etc/sudoers.d/sandbox \
    && chmod 0440 /etc/sudoers.d/sandbox \
    && install -d -o ubuntu -g ubuntu /vercel \
    && usermod --home /vercel ubuntu \
    && chown -R ubuntu:ubuntu /vercel \
    && [ "$(id -u ubuntu):$(id -g ubuntu)" = "1000:1000" ]

# OS libraries Chromium needs (the list `playwright install-deps` would
# install). COPY is cached by content, so this reruns only when the list does.
COPY --from=playwright /out/playwright-deps.txt /tmp/playwright-deps.txt
RUN apt-get update \
    && xargs -a /tmp/playwright-deps.txt apt-get install -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* /tmp/playwright-deps.txt

# Pinned dictionaries plus their licence evidence. The dictionaries are
# GPL/LGPL/MPL licensed and redistributed in this image, so the licence files
# must ship alongside them.
#
# This must stay after the apt install above: `hunspell` depends on
# hunspell-en-us, which ships its own en_US into the same directory, and these
# pinned files have to be the ones that survive.
COPY --from=dictionaries /dictionaries-staging/hunspell/ ${HUNSPELL_DICT_DIR}/
COPY --from=dictionaries /dictionaries-staging/licenses/ /usr/share/doc/hunspell-dictionaries/
COPY --from=dictionaries /dictionaries-staging/SHA256SUMS /usr/share/doc/hunspell-dictionaries/SHA256SUMS

# Fail the build if the shipped dictionaries are not the staged ones (a distro
# package winning the directory), if one is unreadable, or if a locale loses its
# encoding: en_US covers the ASCII path, de_DE_frami UTF-8 round-tripping.
RUN set -eux; \
    chmod -R a+rX "${HUNSPELL_DICT_DIR}" /usr/share/doc/hunspell-dictionaries; \
    (cd "${HUNSPELL_DICT_DIR}" && sha256sum -c --quiet /usr/share/doc/hunspell-dictionaries/SHA256SUMS); \
    [ "$(printf 'hello\nhelo\n' | hunspell -d "${HUNSPELL_DICT_DIR}/en_US" -l)" = "helo" ]; \
    [ "$(printf 'Stra\303\237e\nStrasze\n' | hunspell -d "${HUNSPELL_DICT_DIR}/de_DE_frami" -l)" = "Strasze" ]

ENV HOME=/vercel
ENV VOLTA_HOME=/vercel/.volta
ENV PATH="/vercel/.volta/bin:/vercel/.global/pnpm/bin:/vercel/.global/npm/bin:${PATH}"
ENV PLAYWRIGHT_BROWSERS_PATH=${BROWSER_RUNTIME_DIR}/ms-playwright
# Must track HUNSPELL_DICT_DIR so `hunspell -d en_US` finds the pinned set
# when the image is built with a non-default dictionary path.
ENV DICPATH=${HUNSPELL_DICT_DIR}
USER ubuntu
WORKDIR /vercel

# Install Volta for the sandbox user. PATH above covers non-login shells
# (Sandbox runCommand does not source profile scripts). Volta is a standalone
# binary, so this runs before Node is copied in and stays cached across Node
# bumps.
# Optional pin; omit / leave empty to install the latest Volta release.
ARG VOLTA_VERSION=
RUN set -eux; \
    if [ -n "${VOLTA_VERSION}" ]; then \
      curl -fsSL https://get.volta.sh | bash -s -- --skip-setup --version "${VOLTA_VERSION}"; \
    else \
      curl -fsSL https://get.volta.sh | bash -s -- --skip-setup; \
    fi; \
    volta --version

COPY --link --from=ripgrep /out/bin/rg /usr/local/bin/rg
COPY --link --from=node /opt/node/ /usr/local/
COPY --link --chown=1000:1000 --from=playwright ${BROWSER_RUNTIME_DIR} ${BROWSER_RUNTIME_DIR}

RUN mkdir -p ~/.global/npm ~/.global/pnpm \
    && npm config set prefix ~/.global/npm \
    && pnpm config set global-dir ~/.global/pnpm \
    && pnpm config set global-bin-dir ~/.global/pnpm/bin

# Last: the CLI pin changes most often, and nothing runs after it.
COPY --link --from=hl /out/bin/ /usr/local/bin/

# Sandbox ignores ENTRYPOINT/CMD; keep image metadata for local docker runs.
CMD ["node", "--version"]
