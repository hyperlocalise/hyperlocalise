import type { NameHints, PageInfo } from "./types";

const HEADINGS = "h1, h2, h3, [role='heading']";

function ownText(element: Element | null): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** What the page itself calls an element, nearest name first. */
export function nameHintsOf(element: Element): NameHints {
  const named = (attribute: string) =>
    element.closest(`[${attribute}]`)?.getAttribute(attribute)?.trim() ?? "";
  return {
    testId: named("data-testid"),
    id: element.id,
    label: element.getAttribute("aria-label")?.trim() ?? "",
    heading: ownText(element.matches(HEADINGS) ? element : element.querySelector(HEADINGS)),
  };
}

const RTL_LANGUAGES = new Set(["ar", "arc", "dv", "fa", "he", "ku", "ps", "sd", "ug", "ur", "yi"]);

export function pageInfoOf(doc: Document): PageInfo {
  const locale = doc.documentElement.lang.trim().replaceAll("_", "-").slice(0, 35);
  const computed = doc.defaultView?.getComputedStyle(doc.body ?? doc.documentElement).direction;
  const rtl = computed ? computed === "rtl" : RTL_LANGUAGES.has(locale.split("-")[0] ?? "");
  return { title: doc.title.trim().slice(0, 200), locale, direction: rtl ? "rtl" : "ltr" };
}
