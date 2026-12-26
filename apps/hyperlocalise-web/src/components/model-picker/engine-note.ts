import type { IntlShape } from "react-intl";

import { isLaraThink } from "@/lib/providers/lara/lara-engines";
import {
  choiceProviderLabel,
  type MachineTranslationChoice,
} from "@/lib/providers/shared/model-preferences";

import { modelMessages as m } from "./model-picker.messages";

/**
 * How the machine translation engines of one provider are charged and what they ignore, shown where
 * one is chosen.
 */
export function engineNote(
  formatMessage: IntlShape["formatMessage"],
  engines: readonly MachineTranslationChoice[],
): string {
  const [first] = engines;
  if (first?.source === "byok")
    return formatMessage(m.ownEngineLimits, { engine: choiceProviderLabel(first.provider) });
  const limits = formatMessage(m.laraLimits);
  return engines.some((engine) => engine.source === "managed" && isLaraThink(engine.id))
    ? `${limits} ${formatMessage(m.laraThinkNote)}`
    : limits;
}
