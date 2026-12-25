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
import Image from "next/image";

/** The colour wash of Overview, behind the figures of the QA pages. */
export function QaOverviewBackdrop() {
  return (
    <Image
      src="/images/mesh/mesh-gradient-1784864145512.jpg"
      alt=""
      aria-hidden
      fill
      sizes="(min-width: 1280px) 72rem, 100vw"
      className="object-cover object-center"
      priority
    />
  );
}
