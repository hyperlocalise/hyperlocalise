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
import type { ReactNode } from "react";
import { CheckCircleIcon, CircleHalfIcon, XCircleIcon } from "@phosphor-icons/react/ssr";

import type {
  ComparePillar,
  CompareSupport,
} from "@/components/marketing/compare/compare-page-content";
import {
  BLUSH_MESH_GRADIENT_SRC,
  DUSK_MESH_GRADIENT_SRC,
  LAVENDER_MESH_GRADIENT_SRC,
  MIST_MESH_GRADIENT_SRC,
  SAGE_MESH_GRADIENT_SRC,
  SEAFOAM_MESH_GRADIENT_SRC,
  SectionMeshBackground,
} from "@/components/marketing/hero-frame-mesh-stage";
import { DotGrid } from "@/components/marketing/use-case/use-case-backdrops";
import { cn } from "@/lib/primitives/cn";

export const COMPARE_BRAND_NAME = "Hyperlocalise";

export const COMPARE_SECTION_INNER_CLASS = "mx-auto max-w-7xl px-5 sm:px-8 lg:px-10";
export const COMPARE_EYEBROW_CLASS =
  "text-xs font-semibold tracking-[0.16em] text-primary uppercase";
export const COMPARE_SECTION_TITLE_CLASS =
  "font-heading text-[clamp(2rem,3.6vw,3.25rem)] leading-[1.06] tracking-[-0.035em] text-balance";
export const ON_MESH_SECONDARY_BUTTON_CLASS =
  "rounded-full border-white/30 bg-white/10 px-5 text-white backdrop-blur-md hover:bg-white/20 hover:text-white dark:border-white/30 dark:bg-white/10 dark:hover:bg-white/20";

const COMPARE_MESH_BY_SLUG: Record<string, { hero: string; accent: string }> = {
  crowdin: { hero: SEAFOAM_MESH_GRADIENT_SRC, accent: LAVENDER_MESH_GRADIENT_SRC },
  lokalise: { hero: LAVENDER_MESH_GRADIENT_SRC, accent: BLUSH_MESH_GRADIENT_SRC },
  phrase: { hero: DUSK_MESH_GRADIENT_SRC, accent: LAVENDER_MESH_GRADIENT_SRC },
  smartling: { hero: SAGE_MESH_GRADIENT_SRC, accent: SEAFOAM_MESH_GRADIENT_SRC },
  deepl: { hero: MIST_MESH_GRADIENT_SRC, accent: SAGE_MESH_GRADIENT_SRC },
};

const DEFAULT_COMPARE_MESH = {
  hero: SEAFOAM_MESH_GRADIENT_SRC,
  accent: LAVENDER_MESH_GRADIENT_SRC,
};

/** Mesh gradients for a compare page: `hero` behind the hero, `accent` behind the closing panels. */
export function getCompareMesh(slug?: string) {
  return (slug ? COMPARE_MESH_BY_SLUG[slug] : undefined) ?? DEFAULT_COMPARE_MESH;
}

/** Colour and icon for each support level: green covered, amber partly, red not listed. */
export const SUPPORT_STYLES = {
  yes: {
    Icon: CheckCircleIcon,
    chip: "bg-emerald-500/12 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
    icon: "text-emerald-600 dark:text-emerald-400",
    bar: "bg-emerald-500",
    cell: "bg-emerald-500/[0.06]",
  },
  partial: {
    Icon: CircleHalfIcon,
    chip: "bg-amber-500/14 text-amber-800 ring-amber-500/35 dark:text-amber-300",
    icon: "text-amber-500 dark:text-amber-400",
    bar: "bg-amber-400",
    cell: "bg-amber-500/[0.07]",
  },
  no: {
    Icon: XCircleIcon,
    chip: "bg-rose-500/10 text-rose-700 ring-rose-500/30 dark:text-rose-300",
    icon: "text-rose-500 dark:text-rose-400",
    bar: "bg-rose-400",
    cell: "bg-rose-500/[0.05]",
  },
} as const satisfies Record<CompareSupport, unknown>;

export const SUPPORT_ORDER: readonly CompareSupport[] = ["yes", "partial", "no"];

export type SupportCounts = Record<CompareSupport, number> & { total: number };

export function countSupport(supports: CompareSupport[]): SupportCounts {
  const counts: SupportCounts = { yes: 0, partial: 0, no: 0, total: supports.length };
  for (const support of supports) {
    counts[support] += 1;
  }
  return counts;
}

export function competitorSupports(pillars: ComparePillar[]): CompareSupport[] {
  return pillars.flatMap((pillar) => pillar.rows.map((row) => row.competitorSupport));
}

export function hyperlocaliseSupports(pillars: ComparePillar[]): CompareSupport[] {
  return pillars.flatMap((pillar) => pillar.rows.map(() => "yes" as const));
}

export function SupportIcon({
  support,
  className,
}: {
  support: CompareSupport;
  className?: string;
}) {
  const { Icon, icon } = SUPPORT_STYLES[support];
  return <Icon aria-hidden className={cn("size-5 shrink-0", icon, className)} weight="fill" />;
}

export function SupportChip({
  support,
  label,
  className,
}: {
  support: CompareSupport;
  label: string;
  className?: string;
}) {
  const { Icon, chip } = SUPPORT_STYLES[support];
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-full py-0.5 ps-1 pe-2.5 text-xs font-semibold ring-1 ring-inset",
        chip,
        className,
      )}
    >
      <Icon aria-hidden className="size-4" weight="fill" />
      {label}
    </span>
  );
}

/** One segment per capability, coloured by support, so coverage reads at a glance. */
export function SupportBar({
  supports,
  className,
  segmentClassName,
}: {
  supports: CompareSupport[];
  className?: string;
  segmentClassName?: string;
}) {
  const ordered = [...supports].sort((a, b) => SUPPORT_ORDER.indexOf(a) - SUPPORT_ORDER.indexOf(b));
  return (
    <div aria-hidden className={cn("flex h-2.5 gap-0.5", className)}>
      {ordered.map((support, index) => (
        <span
          key={index}
          className={cn(
            "flex-1 first:rounded-s-full last:rounded-e-full",
            SUPPORT_STYLES[support].bar,
            segmentClassName,
          )}
        />
      ))}
    </div>
  );
}

export function SupportLegend({
  labels,
  tone = "default",
  className,
}: {
  labels: Record<CompareSupport, string>;
  tone?: "default" | "light";
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {SUPPORT_ORDER.map((support) => (
        <li key={support}>
          <SupportChip
            className={tone === "light" ? "bg-white/90 dark:bg-white/90" : undefined}
            label={labels[support]}
            support={support}
          />
        </li>
      ))}
    </ul>
  );
}

export function SectionIntro({
  eyebrow,
  title,
  body,
  align = "start",
  id,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  align?: "start" | "center";
  id?: string;
}) {
  return (
    <div
      className={cn(
        "flex max-w-3xl flex-col gap-4",
        align === "center" && "mx-auto items-center text-center",
      )}
    >
      {eyebrow ? <p className={COMPARE_EYEBROW_CLASS}>{eyebrow}</p> : null}
      <h2 className={COMPARE_SECTION_TITLE_CLASS} id={id}>
        {title}
      </h2>
      {body ? (
        <p className="max-w-2xl text-base leading-7 text-pretty text-muted-foreground sm:text-lg">
          {body}
        </p>
      ) : null}
    </div>
  );
}

/** Full-bleed band with an optional dot grid; content stays in the 7xl column. */
export function CompareBand({
  children,
  dots = false,
  bordered = true,
  className,
  id,
}: {
  children: ReactNode;
  dots?: boolean;
  bordered?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <section
      className={cn(
        "relative isolate scroll-mt-20 overflow-hidden py-20 lg:py-28",
        bordered && "border-t border-border",
        className,
      )}
      id={id}
    >
      {dots ? <DotGrid fade="radial" /> : null}
      <div className={COMPARE_SECTION_INNER_CLASS}>{children}</div>
    </section>
  );
}

/** Dark mesh hero that sits under the transparent marketing navbar. */
export function CompareHeroShell({ meshSrc, children }: { meshSrc: string; children: ReactNode }) {
  return (
    <section className="relative isolate -mt-16 overflow-hidden px-5 pb-20 pt-28 sm:px-8 sm:pt-32 lg:px-10 lg:pb-28">
      <SectionMeshBackground priority src={meshSrc} />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.58)_0%,rgba(0,0,0,0.4)_55%,rgba(0,0,0,0.22)_100%)]"
      />
      <DotGrid fade="top" tone="light" />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-b from-transparent to-background"
      />
      <div className="mx-auto max-w-7xl">{children}</div>
    </section>
  );
}

/** Rounded mesh panel used for closing calls to action and the verdict. */
export function MeshPanel({
  meshSrc,
  children,
  className,
  overlayClassName = "bg-black/35",
}: {
  meshSrc: string;
  children: ReactNode;
  className?: string;
  overlayClassName?: string;
}) {
  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-[1.75rem] text-white shadow-[0_32px_80px_-28px_rgba(0,0,0,0.5)] sm:rounded-[2.25rem]",
        className,
      )}
    >
      <SectionMeshBackground src={meshSrc} />
      <div aria-hidden className={cn("absolute inset-0 -z-10", overlayClassName)} />
      <DotGrid fade="radial" tone="light" />
      {children}
    </div>
  );
}
