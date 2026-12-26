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
import { cn } from "@/lib/primitives/cn";

const LOGOS = {
  openai: "openai-old-logo.webp",
  anthropic: "claude.png",
  gemini: "gemini.webp",
  groq: "groq.webp",
  mistral: "mistral.jpg",
  lara: "lara-logo.svg",
  deepl: "deepl-logo.svg",
  google_translate: "google-translate-logo.svg",
};

/** A company whose models or translation engine can be chosen. */
export type ModelProvider = keyof typeof LOGOS;

/** The logo of a company that makes models. */
export function ProviderLogo({
  provider,
  large = false,
}: {
  provider: ModelProvider;
  large?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-sm",
        large ? "size-6" : "size-4",
        provider === "openai" && "dark:bg-white",
      )}
    >
      <img
        alt=""
        src={"/images/" + LOGOS[provider]}
        width={48}
        height={48}
        loading="lazy"
        decoding="async"
        className={cn(
          "size-full object-contain",
          // Match the visible marks despite the padding in each brand asset.
          provider === "openai" && "scale-[1.85]",
          provider === "anthropic" && "scale-[1.3]",
          provider === "gemini" && "scale-[1.4]",
          // One dark color, so it needs the opposite on a dark background.
          provider === "lara" && "dark:invert",
          provider === "deepl" && "dark:brightness-0 dark:invert",
        )}
      />
    </span>
  );
}
