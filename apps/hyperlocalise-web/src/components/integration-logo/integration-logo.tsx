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

import { cn } from "@/lib/primitives/cn";

/** Black marks, which are white in dark mode. */
const DARK_MARKS = ["braze-logo.svg", "intercom-logo.svg", "iterable-logo.png"];

type IntegrationLogoProps = {
  src: string;
  muted?: boolean;
  className?: string;
};

/** Marks whose black part is white in dark mode while their color stays. */
const DARK_FILES: Partial<Record<string, string>> = {
  "/images/tms/phrase-mark.png": "/images/tms/phrase-mark-dark.png",
};

export function IntegrationLogo({ src, muted = false, className }: IntegrationLogoProps) {
  const darkSrc = DARK_FILES[src];
  const classes = cn(
    "size-5 object-contain",
    DARK_MARKS.some((mark) => src.includes(mark)) && "dark:invert",
    muted && "opacity-75",
    className,
  );

  return (
    <>
      <Image
        src={src}
        alt=""
        width={20}
        height={20}
        className={cn(classes, darkSrc && "dark:hidden")}
      />
      {darkSrc ? (
        <Image
          src={darkSrc}
          alt=""
          width={20}
          height={20}
          className={cn(classes, "hidden dark:block")}
        />
      ) : null}
    </>
  );
}
