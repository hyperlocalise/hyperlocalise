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
import { TranslateIcon } from "@phosphor-icons/react";
import Image from "next/image";
import type { LlmProvider } from "@/lib/database/types";
import { cn } from "@/lib/primitives/cn";
import {
  isMachineTranslationProvider,
  type MachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";

const LOGOS = {
  openai: "openai-old-logo.webp",
  anthropic: "claude.png",
  gemini: "gemini.webp",
  groq: "groq.webp",
  mistral: "mistral.jpg",
} satisfies Record<LlmProvider, string>;
export function ProviderLogo({
  provider,
  large = false,
}: {
  provider: LlmProvider | MachineTranslationProvider;
  large?: boolean;
}) {
  if (isMachineTranslationProvider(provider)) {
    return <TranslateIcon aria-hidden className={cn("shrink-0", large ? "size-6" : "size-4")} />;
  }
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-sm",
        large ? "size-6" : "size-4",
        provider === "openai" && "dark:bg-white",
      )}
    >
      <Image
        alt=""
        src={"/images/" + LOGOS[provider]}
        width={48}
        height={48}
        unoptimized
        className={cn(
          "size-full object-contain",
          // Match the visible marks despite the padding in each brand asset.
          provider === "openai" && "scale-[1.85]",
          provider === "anthropic" && "scale-[1.3]",
          provider === "gemini" && "scale-[1.4]",
        )}
      />
    </span>
  );
}
