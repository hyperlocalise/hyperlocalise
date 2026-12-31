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

/**
 * Something that goes on while people work on, such as uploads. It floats in the corner at the
 * bottom, and stands in the page on a phone, where it would cover the list.
 */
export function FloatingNotice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      data-slot="floating-notice"
      className="overflow-hidden rounded-xl border bg-card text-card-foreground md:fixed md:end-6 md:bottom-6 md:z-notice md:w-96 md:shadow-raised"
    >
      {children}
    </section>
  );
}
