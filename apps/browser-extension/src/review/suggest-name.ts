import type { Capture } from "../capture/types";

const MAX_NAME_LENGTH = 200;

/** "pay-button" and "payButton" as people would write them. */
function words(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_:.]+/g, " ")
    .trim();
}

/** A name from what the page calls itself and the captured part. Never from its address. */
export function suggestName({ info, nameHints }: Capture): string {
  const part = nameHints
    ? words(nameHints.testId) || nameHints.label || nameHints.heading || words(nameHints.id)
    : "";
  return [info.title, part].filter(Boolean).join(" – ").slice(0, MAX_NAME_LENGTH) || "Page";
}

/** A name of its own, so the capture is added beside earlier ones. */
export function withTime(name: string, capturedAt: string): string {
  const [day, time = ""] = capturedAt.split("T");
  return `${name.slice(0, MAX_NAME_LENGTH)} (${day} ${time.slice(0, 8)})`;
}
