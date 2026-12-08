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
import type { ReactElement } from "react";

/**
 * Art for marketing OG images, drawn for Satori (flexbox only, no 3D, no backdrop-filter).
 *
 * The product UI is abstract on purpose: bars for text, one brand-blue row, one green check,
 * locale codes and numbers only. It reads at thumbnail size and needs no translation.
 */

export const ogColors = {
  ink: "#0A0A0A",
  muted: "#6B6B66",
  paper: "#FAFAF8",
  line: "#E4E4E0",
  bar: "#E6E6E2",
  barStrong: "#CFCFC9",
  primary: "#1643D5",
  primaryTint: "#EEF5FF",
  primarySoft: "#CFDCFF",
  secondary: "#28A948",
  secondaryInk: "#1E7A36",
  secondaryTint: "#ECFDEC",
  secondarySoft: "#82EB8D",
} as const;

/** Mesh backdrops from public/images/mesh, with the text colours that read on each. */
export const ogMeshes = {
  seafoam: { file: "mesh-gradient-1784864145512.jpg", ink: "#0A0A0A", hi: "#1643D5", wash: 0.3 },
  lavender: { file: "mesh-gradient-1784864042890.jpg", ink: "#0A0A0A", hi: "#1643D5", wash: 0.22 },
  sage: { file: "mesh-gradient-1784864073608.jpg", ink: "#0A0A0A", hi: "#1643D5", wash: 0.22 },
  dusk: { file: "mesh-gradient-1784863799475.jpg", ink: "#FFFFFF", hi: "#D3FAD1", wash: 0 },
  blush: { file: "mesh-gradient-1788785752729.jpg", ink: "#0A0A0A", hi: "#1643D5", wash: 0.12 },
  rose: { file: "mesh-gradient-1788785848827.jpg", ink: "#0A0A0A", hi: "#1643D5", wash: 0.12 },
  mist: { file: "mesh-gradient-1788785908604.jpg", ink: "#0A0A0A", hi: "#1643D5", wash: 0.15 },
} as const;

export type OgMesh = keyof typeof ogMeshes;

export type OgMotif = "ripples" | "constellation" | "planes";

export type OgIllustration = "editor" | "glossary" | "qa" | "agents" | "studio" | "integrations";

const c = ogColors;

/** A rounded bar standing in for a line of text. */
function Bar({ w, color = c.bar, h = 9 }: { w: number | string; color?: string; h?: number }) {
  return (
    <div style={{ display: "flex", width: w, height: h, borderRadius: h / 2, background: color }} />
  );
}

function LocaleChip({ code, active = false }: { code: string; active?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: "0.02em",
        padding: "3px 9px",
        borderRadius: 7,
        background: active ? c.primary : "#F1F1EE",
        color: active ? "#FFFFFF" : c.muted,
      }}
    >
      {code}
    </div>
  );
}

function Check({ size = 28 }: { size?: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size,
        background: c.secondary,
      }}
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
        <path
          d="M5 12.5l4.5 4.5L19 7.5"
          stroke="#FFFFFF"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** A floating card with a soft shadow, for the one result an image points at. */
export function FloatCard({
  children,
  style,
}: {
  children: ReactElement | ReactElement[];
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        alignItems: "center",
        gap: 14,
        background: "#FFFFFF",
        borderRadius: 16,
        padding: "16px 20px",
        boxShadow: "0 0 0 1px rgba(16,40,80,0.06), 0 22px 44px -18px rgba(16,40,80,0.45)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** A window with a title bar. Its children are the screen. */
export function OgWindow({
  children,
  style,
}: {
  children: ReactElement | ReactElement[];
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        flexDirection: "column",
        background: "#FFFFFF",
        borderRadius: 18,
        overflow: "hidden",
        boxShadow:
          "0 0 0 1px rgba(6,38,56,0.07), 0 12px 28px -10px rgba(6,38,56,0.16), 0 48px 96px -32px rgba(6,38,56,0.36)",
        ...style,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          height: 34,
          padding: "0 16px",
          background: "#FBFBFA",
          borderBottom: "1px solid #EDEDEA",
        }}
      >
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{
              display: "flex",
              width: 10,
              height: 10,
              borderRadius: 10,
              background: "#E2E2DE",
            }}
          />
        ))}
      </div>
      {children}
    </div>
  );
}

function Row({
  children,
  active = false,
}: {
  children: ReactElement | ReactElement[];
  active?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "16px 24px",
        borderBottom: "1px solid #F1F1EE",
        background: active ? c.primaryTint : "transparent",
        boxShadow: active ? `inset 4px 0 0 ${c.primary}` : "none",
      }}
    >
      {children}
    </div>
  );
}

/** Strings in many locales, one selected. */
function Editor() {
  const rows: [string, number, number, boolean][] = [
    ["DE", 1, 0.8, false],
    ["JA", 1, 0.9, true],
    ["FR", 1, 0.7, false],
    ["KO", 0.8, 0.6, false],
    ["ES", 0.9, 0.75, false],
  ];
  return (
    <div style={{ display: "flex", flex: 1 }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 18,
          width: 130,
          padding: "26px 20px",
          borderRight: "1px solid #F1F1EE",
        }}
      >
        <Bar w="70%" color={c.primary} />
        <Bar w="100%" />
        <Bar w="80%" />
        <Bar w="90%" />
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <Row>
          <Bar w={150} h={12} color={c.barStrong} />
          <div style={{ display: "flex", flex: 1 }} />
          <LocaleChip code="12" />
        </Row>
        {rows.map(([code, a, b, active]) => (
          <Row key={code} active={active}>
            <Bar w={`${a * 34}%`} color={active ? c.primarySoft : c.bar} />
            <Bar w={`${b * 30}%`} color={active ? c.primarySoft : "#ECECE8"} />
            <div style={{ display: "flex", flex: 1 }} />
            <LocaleChip code={code} active={active} />
          </Row>
        ))}
      </div>
    </div>
  );
}

/** A source line and its translation, with the glossary term caught in both. */
function Glossary() {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <Row>
        <Bar w={90} />
        <Bar w={110} h={12} color={c.primary} />
        <Bar w={120} />
        <div style={{ display: "flex", flex: 1 }} />
        <LocaleChip code="EN" />
      </Row>
      <Row active>
        <Bar w={110} color={c.primarySoft} />
        <div
          style={{
            display: "flex",
            padding: "4px 8px",
            borderRadius: 8,
            background: c.secondaryTint,
            boxShadow: `inset 0 0 0 1px ${c.secondarySoft}`,
          }}
        >
          <Bar w={120} h={10} color={c.secondary} />
        </div>
        <div style={{ display: "flex", flex: 1 }} />
        <LocaleChip code="DE" active />
      </Row>
      <Row>
        <Bar w={140} />
        <Bar w={80} color={c.secondarySoft} />
        <div style={{ display: "flex", flex: 1 }} />
        <LocaleChip code="JA" />
      </Row>
      <Row>
        <Bar w={200} />
        <div style={{ display: "flex", flex: 1 }} />
        <LocaleChip code="FR" />
      </Row>
    </div>
  );
}

/** Checks passing down a list, one score. */
function Qa() {
  const rows = [true, true, false, true];
  return (
    <div style={{ display: "flex", flex: 1 }}>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {rows.map((ok, i) => (
          <Row key={i} active={!ok}>
            {ok ? (
              <Check size={24} />
            ) : (
              <div
                style={{
                  display: "flex",
                  width: 24,
                  height: 24,
                  borderRadius: 24,
                  background: "#F2B544",
                }}
              />
            )}
            <Bar w={`${[44, 36, 40, 30][i]}%`} color={ok ? c.bar : c.primarySoft} />
          </Row>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          width: 200,
          borderLeft: "1px solid #F1F1EE",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 104,
            height: 104,
            borderRadius: 104,
            border: `9px solid ${c.secondary}`,
            fontSize: 34,
            fontWeight: 700,
            color: c.secondaryInk,
          }}
        >
          98
        </div>
        <Bar w={80} />
      </div>
    </div>
  );
}

/** A trigger, an agent and a passed check, joined. */
function Agents() {
  const node = (fill: string, accent: ReactElement, w: number) => (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "14px 18px",
        borderRadius: 14,
        background: fill,
        boxShadow: "inset 0 0 0 1px rgba(16,40,80,0.08)",
      }}
    >
      {accent}
      <Bar w={w} />
    </div>
  );
  const link = (
    <div
      style={{ display: "flex", width: 2, height: 22, marginLeft: 38, background: c.primarySoft }}
    />
  );
  const outputs = ["JA", "DE", "FR", "KO"];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 36, padding: "28px 36px" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 400 }}>
        {node("#FFFFFF", <LocaleChip code="EN" />, 240)}
        {link}
        {node(
          c.primaryTint,
          <div
            style={{
              display: "flex",
              width: 26,
              height: 26,
              borderRadius: 8,
              background: c.primary,
            }}
          />,
          280,
        )}
        {link}
        {node(c.secondaryTint, <Check size={26} />, 200)}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
        {outputs.map((code, i) => (
          <div
            key={code}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 14px",
              borderRadius: 12,
              boxShadow: "inset 0 0 0 1px rgba(16,40,80,0.08)",
            }}
          >
            <LocaleChip code={code} active={i === 0} />
            <Bar w={`${[60, 50, 56, 44][i]}%`} />
            <div style={{ display: "flex", flex: 1 }} />
            <Check size={22} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Creatives in a grid, each tagged with its locale. */
function Studio() {
  const tiles: [string, string, boolean][] = [
    ["EN", "#DCE7F7", false],
    ["JA", c.primarySoft, true],
    ["DE", "#E3EFE4", false],
    ["FR", "#F3E6DA", false],
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: 24 }}>
      {tiles.map(([code, tone, active]) => (
        <div
          key={code}
          style={{
            display: "flex",
            flexDirection: "column",
            width: 182,
            borderRadius: 14,
            overflow: "hidden",
            boxShadow: active ? `0 0 0 3px ${c.primary}` : "inset 0 0 0 1px rgba(16,40,80,0.08)",
          }}
        >
          <div style={{ display: "flex", height: 92, background: tone }} />
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px" }}>
            <Bar w={90} />
            <div style={{ display: "flex", flex: 1 }} />
            <LocaleChip code={code} active={active} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The mark in the middle, tools around it. */
function Integrations({ markSrc }: { markSrc: string }) {
  const tile = (key: number, accent = false) => (
    <div
      key={key}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: 170,
        padding: "14px 16px",
        borderRadius: 14,
        background: accent ? c.secondaryTint : "#FFFFFF",
        boxShadow: "inset 0 0 0 1px rgba(16,40,80,0.08)",
      }}
    >
      <div
        style={{
          display: "flex",
          width: 24,
          height: 24,
          borderRadius: 7,
          background: accent ? c.secondary : c.barStrong,
        }}
      />
      <Bar w={84} />
    </div>
  );
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 28,
        padding: 28,
        flex: 1,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {tile(0)}
        {tile(1, true)}
        {tile(2)}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 96,
          height: 96,
          borderRadius: 24,
          background: c.primaryTint,
          boxShadow: `0 0 0 2px ${c.primary}`,
        }}
      >
        <img alt="" src={markSrc} width={56} height={56} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {tile(3)}
        {tile(4)}
        {tile(5)}
      </div>
    </div>
  );
}

export function OgScreen({ kind, markSrc }: { kind: OgIllustration; markSrc: string }) {
  switch (kind) {
    case "glossary":
      return <Glossary />;
    case "qa":
      return <Qa />;
    case "agents":
      return <Agents />;
    case "studio":
      return <Studio />;
    case "integrations":
      return <Integrations markSrc={markSrc} />;
    default:
      return <Editor />;
  }
}

/** Abstract line art for news without a screen. */
export function OgMotifArt({ kind, size }: { kind: OgMotif; size: number }) {
  const p = c.primary;
  const g = c.secondary;
  if (kind === "constellation") {
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 200 160" fill="none">
        <path
          d="M40 40 92 30 140 52 172 26M92 30 104 84 140 52 158 104 104 84 62 110 40 40M104 84 120 136 158 104M62 110 120 136"
          stroke={p}
          strokeWidth={0.7}
          strokeOpacity={0.4}
        />
        {[
          [40, 40, 2.5],
          [92, 30, 3],
          [172, 26, 2.5],
          [62, 110, 2.5],
          [120, 136, 3],
          [158, 104, 2.5],
        ].map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={p} />
        ))}
        <circle cx={140} cy={52} r={6} fill={g} />
        <circle cx={140} cy={52} r={11} stroke={g} strokeWidth={0.8} strokeOpacity={0.5} />
        <circle cx={104} cy={84} r={4.5} fill={g} />
      </svg>
    );
  }
  if (kind === "planes") {
    return (
      <svg width={size} height={size * 0.8} viewBox="0 0 200 160" fill="none">
        <path d="M30 44 100 16 170 44 100 72Z" fill={c.primaryTint} stroke={p} strokeWidth={0.8} />
        {[0.7, 0.5, 0.35, 0.2].map((o, i) => (
          <path
            key={o}
            d={`M30 ${62 + i * 18} 100 ${90 + i * 18} 170 ${62 + i * 18}`}
            stroke={p}
            strokeWidth={0.8}
            strokeOpacity={o}
          />
        ))}
        <path d="M82 40 100 33 118 40 100 47Z" fill={g} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 200 160" fill="none">
      {[
        [16, 0.9],
        [32, 0.6],
        [50, 0.4],
        [70, 0.25],
        [92, 0.14],
      ].map(([r, o]) => (
        <circle key={r} cx={100} cy={80} r={r} stroke={p} strokeWidth={0.8} strokeOpacity={o} />
      ))}
      <circle cx={100} cy={80} r={5} fill={g} />
      <circle cx={52} cy={66} r={2.5} fill={p} />
      <circle cx={118} cy={128} r={2.5} fill={g} />
    </svg>
  );
}

export { Check as OgCheck };
