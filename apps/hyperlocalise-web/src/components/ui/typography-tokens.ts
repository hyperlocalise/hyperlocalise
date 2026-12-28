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

export const typographyAlignments = ["start", "center", "end", "inherit"] as const;
export type TypographyAlignment = (typeof typographyAlignments)[number];

export const typographyAlignmentClassNames = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
  inherit: undefined,
} as const satisfies Record<TypographyAlignment, string | undefined>;

export const typographyTones = [
  "content",
  "subtle",
  "subtlest",
  "primary",
  "critical",
  "info",
  "positive",
  "warn",
  "inherit",
] as const;
export type TypographyTone = (typeof typographyTones)[number];

export const typographyToneClassNames = {
  content: "text-foreground",
  subtle: "text-muted-foreground",
  subtlest: "text-subtle-foreground",
  primary: "text-primary",
  critical: "text-destructive",
  info: "text-info",
  positive: "text-success",
  warn: "text-warning",
  inherit: undefined,
} as const satisfies Record<TypographyTone, string | undefined>;
