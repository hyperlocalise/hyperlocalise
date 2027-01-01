"use client";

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
import { useRef, type ReactNode } from "react";

import type { AppLocale } from "@/lib/app-i18n/locales";

import { glideTo } from "./ask-flight";
import type { CompareMatrixData } from "./build-compare-matrix";
import { CompareFall } from "./compare-fall";
import { CompareMatrix, type CompareMatrixHandle } from "./compare-matrix";
import { PictureWindow } from "./picture-window";

/** The voices falling into place, and under them the whole matrix, over one picture. */
export function CompareScene({
  matrix,
  locale,
  label,
  intro,
}: {
  matrix: CompareMatrixData;
  locale: AppLocale;
  label: string;
  /** The heading between the two. */
  intro: ReactNode;
}) {
  const table = useRef<CompareMatrixHandle>(null);
  const start = useRef<HTMLDivElement>(null);
  return (
    <PictureWindow priority>
      <CompareFall
        locale={locale}
        matrix={matrix}
        onSeeRow={(id) => table.current?.openRow(id)}
        onSkip={() => {
          glideTo(() => window.scrollY + (start.current?.getBoundingClientRect().top ?? 0) - 64);
          start.current?.focus({ preventScroll: true });
        }}
      />
      <div ref={start} className="outline-none" tabIndex={-1}>
        {intro}
        <CompareMatrix ref={table} label={label} locale={locale} matrix={matrix} />
      </div>
    </PictureWindow>
  );
}
