/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { CSSProperties, ReactElement } from "react";
import { ImageResponse } from "next/og";

import { DEFAULT_APP_LOCALE, normalizeAppLocale, type AppLocale } from "@/lib/app-i18n/locales";
import {
  brandLogomarkLightModeSvgSrc,
  brandLogotypoLightModeSvgSrc,
} from "@/lib/brand/brand-assets";

import { loadMarketingOgFonts } from "./load-marketing-og-fonts";
import {
  FloatCard,
  OgCheck,
  OgMotifArt,
  OgScreen,
  OgWindow,
  ogColors,
  ogMeshes,
  type OgIllustration,
  type OgMesh,
  type OgMotif,
} from "./marketing-og-art";

export type { OgIllustration, OgMesh, OgMotif };

export const marketingOgImageSize = { width: 1200, height: 630 } as const;
export const marketingOgImageContentType = "image/png";

/**
 * hero: headline on a mesh, the product bleeding in from the right (home).
 * feature: centred headline on a mesh over an abstract screen of the feature (product pages).
 * announce: light paper, headline and abstract line art (blog, company, comparisons).
 * plain: white, the title and description, no art (legal and reference pages).
 */
export type MarketingOgVariant = "hero" | "feature" | "announce" | "plain";

type CreateMarketingOgImageOptions = {
  heading: string;
  description: string;
  /** App locale — selects heading/body faces that include the needed glyphs. */
  locale?: string;
  size?: { width: number; height: number };
  /** Default: announce. */
  variant?: MarketingOgVariant;
  /** The phrase of the heading drawn in the highlight colour. Default: the part after a colon or dash, else the last words. */
  highlight?: string | null;
  /** A small pill above the heading, already localised. */
  eyebrow?: string;
  /** A line under the description, like a date and author. */
  meta?: string;
  /** hero and feature. Default: seafoam. */
  mesh?: OgMesh;
  /** hero and feature. Default: editor. */
  illustration?: OgIllustration;
  /** announce. Default: ripples. */
  motif?: OgMotif;
};

const publicFile = (path: string) =>
  readFile(join(process.cwd(), "public", path.replace(/^\//, "")));

/** The light-mode logo SVGs, recoloured. Satori draws SVG data URIs as images. */
const logoSvgPromise = Promise.all([
  publicFile(brandLogomarkLightModeSvgSrc),
  publicFile(brandLogotypoLightModeSvgSrc),
]).then(([mark, type]) => ({ mark: mark.toString("utf8"), type: type.toString("utf8") }));

const meshCache = new Map<OgMesh, Promise<string>>();
function meshSrc(mesh: OgMesh) {
  if (!meshCache.has(mesh)) {
    meshCache.set(
      mesh,
      publicFile(`images/mesh/${ogMeshes[mesh].file}`).then(
        (data) => `data:image/jpeg;base64,${data.toString("base64")}`,
      ),
    );
  }
  return meshCache.get(mesh)!;
}

function svgSrc(svg: string, color: string) {
  const recoloured = svg.replace(/fill="(?!none)[^"]*"/g, `fill="${color}"`);
  return `data:image/svg+xml;base64,${Buffer.from(recoloured).toString("base64")}`;
}

function resolveOgLocale(locale: string | undefined): AppLocale {
  if (!locale) {
    return DEFAULT_APP_LOCALE;
  }
  return normalizeAppLocale(locale) ?? DEFAULT_APP_LOCALE;
}

/** Splits the heading into the plain part and the highlighted phrase. */
export function splitOgHeading(
  heading: string,
  highlight?: string | null,
): { before: string; phrase: string; after: string } {
  if (highlight === null) {
    return { before: heading, phrase: "", after: "" };
  }
  if (highlight) {
    const at = heading.indexOf(highlight);
    if (at >= 0) {
      return {
        before: heading.slice(0, at),
        phrase: highlight,
        after: heading.slice(at + highlight.length),
      };
    }
  }
  // "Title: phrase", "Title — phrase", or "First sentence. Second sentence."
  const sep = heading.match(/^(.{6,}?)(\s*[:—–]\s+|\s+-\s+|\.\s+)(.+)$/);
  if (sep) {
    return { before: `${sep[1]}${sep[2]}`, phrase: sep[3]!, after: "" };
  }
  const words = heading.split(" ");
  // No spaces (Chinese, Japanese): no highlight rather than a broken one.
  if (words.length < 4) {
    return { before: heading, phrase: "", after: "" };
  }
  const n = Math.min(3, Math.ceil(words.length / 3));
  return {
    before: `${words.slice(0, -n).join(" ")} `,
    phrase: words.slice(-n).join(" "),
    after: "",
  };
}

export function ogHeadingFontSize(heading: string, base: number) {
  if (heading.length > 72) {
    return Math.round(base * 0.7);
  }
  if (heading.length > 48) {
    return Math.round(base * 0.84);
  }
  return base;
}

/**
 * How many lines the heading takes, and the box width that balances them (Satori has no
 * text-wrap: balance), so a long heading doesn't leave one word alone on its last line.
 * Widths are estimated from Google Sans Flex Bold at -0.035em (about 0.53em a letter).
 */
export function ogHeadingLayout(heading: string, size: number, width: number) {
  const words = heading.split(" ").filter(Boolean);
  // Each word is its letters plus the gap after it (0.24em).
  const total = words.reduce((n, w) => n + (w.length * 0.53 + 0.24) * size, 0);
  // Text with no spaces (Chinese, Japanese) wraps by itself: leave its box alone.
  if (words.length < 2) {
    return { lines: Math.max(1, Math.ceil((heading.length * size) / width)), boxWidth: width };
  }
  const lines = Math.max(1, Math.ceil(total / width));
  return { lines, boxWidth: lines > 1 ? Math.min(width, total / lines + size * 2.4) : width };
}

function clip(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * The heading as one word per flex item, so it wraps by word with the phrase coloured
 * (Satori lays out every child of a flex row as its own box).
 */
function Heading({
  heading,
  highlight,
  size,
  color,
  hi,
  family,
  align = "left",
  width,
}: {
  heading: string;
  highlight?: string | null;
  size: number;
  color: string;
  hi: string;
  family: string;
  align?: "left" | "center";
  width: number;
}) {
  const { before, phrase, after } = splitOgHeading(heading, highlight);
  const words = [
    ...before.split(" ").map((w) => ({ w, on: false })),
    ...phrase.split(" ").map((w) => ({ w, on: true })),
    ...after.split(" ").map((w) => ({ w, on: false })),
  ].filter((p) => p.w);
  const { boxWidth } = ogHeadingLayout(heading, size, width);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        width: boxWidth,
        fontFamily: family,
        fontSize: size,
        fontWeight: 700,
        letterSpacing: "-0.035em",
        lineHeight: 1.08,
        color,
      }}
    >
      {words.map((p, i) => (
        <span key={i} style={{ color: p.on ? hi : color, marginRight: size * 0.24 }}>
          {p.w}
        </span>
      ))}
    </div>
  );
}

function Eyebrow({ text, onMesh }: { text: string; onMesh: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        fontSize: 18,
        fontWeight: 700,
        padding: "6px 14px",
        borderRadius: 999,
        background: onMesh ? "#FFFFFF" : ogColors.primaryTint,
        color: ogColors.primary,
        boxShadow: `inset 0 0 0 1px ${ogColors.primary}22`,
      }}
    >
      {text}
    </div>
  );
}

function Lockup({ markSrc, typeSrc, h }: { markSrc: string; typeSrc: string; h: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: h * 0.26 }}>
      {/* The mark's viewBox has padding: scale it up so its ink matches the wordmark. */}
      <img alt="" src={markSrc} width={h * 1.55} height={h * 1.55} style={{ margin: -h * 0.27 }} />
      <img alt="" src={typeSrc} width={h * 0.74 * (1246 / 231)} height={h * 0.74} />
    </div>
  );
}

function Mesh({
  src,
  mesh,
  size,
}: {
  src: string;
  mesh: OgMesh;
  size: { width: number; height: number };
}) {
  const w = ogMeshes[mesh].wash;
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        display: "flex",
        width: size.width,
        height: size.height,
      }}
    >
      <img
        alt=""
        src={src}
        width={size.width}
        height={size.height}
        style={{ position: "absolute", top: 0, left: 0, objectFit: "cover" }}
      />
      {w > 0 ? (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            display: "flex",
            width: size.width,
            height: size.height,
            backgroundImage: `radial-gradient(120% 100% at 0% 0%, rgba(255,255,255,${Math.min(1, w * 1.5).toFixed(2)}), rgba(255,255,255,${(w * 0.35).toFixed(2)}) 70%)`,
          }}
        />
      ) : (
        <div style={{ display: "flex" }} />
      )}
    </div>
  );
}

export async function createMarketingOgImage({
  heading,
  description,
  locale,
  size = marketingOgImageSize,
  variant = "announce",
  highlight,
  eyebrow,
  meta,
  mesh = "seafoam",
  illustration = "editor",
  motif = "ripples",
}: CreateMarketingOgImageOptions) {
  const resolvedLocale = resolveOgLocale(locale);
  const onMesh = variant === "hero" || variant === "feature";
  const [logos, ogFonts, meshData] = await Promise.all([
    logoSvgPromise,
    loadMarketingOgFonts(resolvedLocale),
    onMesh ? meshSrc(mesh) : Promise.resolve(""),
  ]);
  const { width: W, height: H } = size;
  const theme = onMesh ? ogMeshes[mesh] : { ink: ogColors.ink, hi: ogColors.primary };
  const markSrc = svgSrc(logos.mark, theme.ink);
  const typeSrc = svgSrc(logos.type, theme.ink);
  const brandMarkSrc = svgSrc(logos.mark, ogColors.primary);
  const m = 56;
  const body: CSSProperties = {
    fontFamily: ogFonts.bodyFontFamily,
    fontWeight: 400,
    color: theme.ink,
    opacity: 0.72,
  };

  let content: ReactElement;
  if (variant === "hero") {
    const hs = ogHeadingFontSize(heading, 64);
    content = (
      <div style={{ display: "flex", width: W, height: H }}>
        <div style={{ position: "absolute", left: m, top: m, display: "flex" }}>
          <Lockup markSrc={markSrc} typeSrc={typeSrc} h={30} />
        </div>
        <div
          style={{
            position: "absolute",
            left: m,
            top: H * 0.3,
            display: "flex",
            flexDirection: "column",
            gap: 22,
            width: W * 0.44,
          }}
        >
          {eyebrow ? (
            <div style={{ display: "flex" }}>
              <Eyebrow text={eyebrow} onMesh />
            </div>
          ) : (
            <div style={{ display: "flex" }} />
          )}
          <Heading
            heading={heading}
            highlight={highlight}
            size={hs}
            color={theme.ink}
            hi={theme.hi}
            family={ogFonts.headingFontFamily}
            width={W * 0.44}
          />
          <div style={{ ...body, display: "flex", fontSize: 24, lineHeight: 1.4 }}>
            {clip(description, 90)}
          </div>
        </div>
        <OgWindow style={{ left: W * 0.53, top: H * 0.2, width: W * 0.52, height: H * 0.86 }}>
          <OgScreen kind={illustration} markSrc={brandMarkSrc} />
        </OgWindow>
        <FloatCard style={{ left: W * 0.47, bottom: H * 0.12 }}>
          <OgCheck size={34} />
          <div
            style={{ display: "flex", fontSize: 26, fontWeight: 700, color: ogColors.secondaryInk }}
          >
            98%
          </div>
        </FloatCard>
      </div>
    );
  } else if (variant === "feature") {
    const hs = ogHeadingFontSize(heading, 56);
    const top = m + 64 + (eyebrow ? 52 : 0);
    const { lines } = ogHeadingLayout(heading, hs, W * 0.8);
    const windowTop = top + Math.min(3, lines) * hs * 1.1 + 40;
    content = (
      <div style={{ display: "flex", width: W, height: H }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: m,
            width: W,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <Lockup markSrc={markSrc} typeSrc={typeSrc} h={28} />
        </div>
        {eyebrow ? (
          <div
            style={{
              position: "absolute",
              left: 0,
              top: m + 60,
              width: W,
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Eyebrow text={eyebrow} onMesh />
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}
        <div
          style={{
            position: "absolute",
            left: W * 0.1,
            top,
            width: W * 0.8,
            display: "flex",
            justifyContent: "center",
          }}
        >
          <Heading
            heading={heading}
            highlight={highlight}
            size={hs}
            color={theme.ink}
            hi={theme.hi}
            family={ogFonts.headingFontFamily}
            width={W * 0.8}
            align="center"
          />
        </div>
        <OgWindow
          style={{
            left: W * 0.15,
            top: windowTop,
            width: W * 0.7,
            height: H - windowTop + 24,
            borderRadius: "18px 18px 0 0",
          }}
        >
          <OgScreen kind={illustration} markSrc={brandMarkSrc} />
        </OgWindow>
      </div>
    );
  } else if (variant === "plain") {
    const hs = ogHeadingFontSize(heading, 60);
    content = (
      <div style={{ display: "flex", width: W, height: H, background: "#FFFFFF" }}>
        <div style={{ position: "absolute", left: m, top: m, display: "flex" }}>
          <Lockup markSrc={markSrc} typeSrc={typeSrc} h={30} />
        </div>
        <div
          style={{
            position: "absolute",
            left: m,
            top: H * 0.3,
            display: "flex",
            flexDirection: "column",
            gap: 22,
            width: W * 0.8,
          }}
        >
          <Heading
            heading={heading}
            highlight={null}
            size={hs}
            color={ogColors.ink}
            hi={ogColors.primary}
            family={ogFonts.headingFontFamily}
            width={W * 0.8}
          />
          <div
            style={{ ...body, display: "flex", fontSize: 26, lineHeight: 1.45, maxWidth: W * 0.7 }}
          >
            {clip(description, 140)}
          </div>
        </div>
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            display: "flex",
            width: 10,
            height: H,
            backgroundImage: `linear-gradient(180deg, ${ogColors.primary}, ${ogColors.secondary})`,
          }}
        />
      </div>
    );
  } else {
    const hs = ogHeadingFontSize(heading, 62);
    content = (
      <div
        style={{
          display: "flex",
          width: W,
          height: H,
          background: ogColors.paper,
          backgroundImage: `radial-gradient(${ogColors.line} 1.4px, transparent 1.6px)`,
          backgroundSize: "26px 26px",
        }}
      >
        <div style={{ position: "absolute", left: m, top: m, display: "flex" }}>
          <Lockup markSrc={markSrc} typeSrc={typeSrc} h={30} />
        </div>
        <div
          style={{
            position: "absolute",
            right: W * 0.02,
            top: 0,
            height: H,
            display: "flex",
            alignItems: "center",
          }}
        >
          <OgMotifArt kind={motif} size={Math.min(W * 0.44, (H * 0.9) / 0.8)} />
        </div>
        <div
          style={{
            position: "absolute",
            left: m,
            top: H * 0.28,
            display: "flex",
            flexDirection: "column",
            gap: 22,
            width: W * 0.54,
          }}
        >
          {eyebrow ? (
            <div style={{ display: "flex" }}>
              <Eyebrow text={eyebrow} onMesh={false} />
            </div>
          ) : (
            <div style={{ display: "flex" }} />
          )}
          <Heading
            heading={heading}
            highlight={highlight}
            size={hs}
            color={ogColors.ink}
            hi={ogColors.primary}
            family={ogFonts.headingFontFamily}
            width={W * 0.54}
          />
          <div style={{ ...body, display: "flex", fontSize: 24, lineHeight: 1.45 }}>
            {clip(description, 120)}
          </div>
          {meta ? (
            <div style={{ display: "flex", fontSize: 20, color: ogColors.muted }}>{meta}</div>
          ) : (
            <div style={{ display: "flex" }} />
          )}
        </div>
      </div>
    );
  }

  return new ImageResponse(
    <div
      style={{
        position: "relative",
        display: "flex",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: ogColors.paper,
      }}
    >
      {onMesh ? (
        <Mesh src={meshData} mesh={mesh} size={size} />
      ) : (
        <div style={{ display: "flex" }} />
      )}
      {content}
    </div>,
    {
      ...size,
      fonts: ogFonts.fonts,
    },
  );
}

export function toMarketingOgHeading(title: string) {
  return title.replace(/\s*\|\s*Hyperlocalise\s*$/i, "").trim() || title;
}
