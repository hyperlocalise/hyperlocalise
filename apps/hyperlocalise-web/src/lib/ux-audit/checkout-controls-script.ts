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
import { z } from "zod";

const LIMITS = { maxControls: 90, maxTextChars: 120, maxOptions: 12 };

/** Marks the control on the page, so that it is found again to act on it. */
export const CONTROL_ATTRIBUTE = "data-ux-audit-control";

/**
 * Source of a function that runs in the page. It lists what a visitor can press or fill in, and
 * whether the page asks for a payment. Kept as text, as in `page-evidence-script.ts`.
 */
const CONTROLS_SOURCE = `(limits) => {
  const clean = (value) => (value || "").replace(/\\s+/g, " ").trim().slice(0, limits.maxTextChars);
  const shown = (element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 1 && box.height > 1 && style.visibility !== "hidden" && style.display !== "none";
  };
  const labelOf = (element) => {
    const labelled = (element.getAttribute("aria-labelledby") || "").split(/\\s+/).filter(Boolean)
      .map((id) => (document.getElementById(id) || {}).innerText);
    const label = element.labels && element.labels[0] ? element.labels[0].innerText : "";
    const own = element.matches("a,button,[role=button]")
      ? element.innerText || (element.querySelector("img") || {}).alt
      : element.matches("input[type=submit],input[type=button]") ? element.value : "";
    return clean([own, label, ...labelled, element.getAttribute("aria-label"),
      element.getAttribute("placeholder"), element.getAttribute("title")].filter(Boolean)[0] || element.name);
  };
  for (const old of document.querySelectorAll("[${CONTROL_ATTRIBUTE}]")) old.removeAttribute("${CONTROL_ATTRIBUTE}");
  const dialogs = [...document.querySelectorAll("dialog[open],[role=dialog],[aria-modal=true]")].filter(shown);
  const controls = [];
  const found = [...document.querySelectorAll("a[href],button,[role=button],input,select,textarea")];
  // What a dialog has on top of the page comes first, then the page's own content before its menus.
  const rank = (element) => dialogs.some((dialog) => dialog.contains(element)) ? 0
    : element.closest("header,nav,footer") ? 2 : 1;
  const ordered = found.map((element, index) => ({ element, index, rank: rank(element) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  for (const { element } of ordered) {
    if (controls.length >= limits.maxControls) break;
    const type = (element.getAttribute("type") || "").toLowerCase();
    if (type === "hidden" || element.disabled) continue;
    const choice = type === "radio" || type === "checkbox";
    if (!shown(element) && !(choice && element.labels && element.labels[0] && shown(element.labels[0]))) continue;
    const kind = element.tagName === "A" ? "link"
      : element.tagName === "SELECT" ? "select"
      : choice ? type
      : element.tagName === "TEXTAREA" || (element.tagName === "INPUT" && !["submit", "button", "image", "reset"].includes(type)) ? "text"
      : "button";
    const label = labelOf(element);
    if (!label && kind !== "text") continue;
    const id = "k" + controls.length;
    element.setAttribute("${CONTROL_ATTRIBUTE}", id);
    controls.push({
      id, kind, label, type,
      name: clean([element.getAttribute("name"), element.id].filter(Boolean).join(" ")),
      autocomplete: clean(element.getAttribute("autocomplete")),
      required: Boolean(element.required || element.getAttribute("aria-required") === "true"),
      filled: choice ? element.checked : kind === "text" || kind === "select" ? Boolean(element.value) : false,
      options: kind === "select" ? [...element.options].slice(0, limits.maxOptions).map((option) => clean(option.text)) : [],
      optionCount: kind === "select" ? element.options.length : 0,
    });
  }
  const cardFrame = [...document.querySelectorAll("iframe")].some((frame) => {
    const about = [frame.title, frame.name, frame.id].join(" ");
    return shown(frame) && /card|credit|cvc|cvv|payment input|payment-element|hosted.?field/i.test(about) && !/button|gift/i.test(about);
  });
  return { controls, cardFrame };
}`;

/** The expression to evaluate in a page. */
export const checkoutControlsExpression = `(${CONTROLS_SOURCE})(${JSON.stringify(LIMITS)})`;

/** A website's own scripts can change what a page reports, so it is checked. */
export const checkoutControlsSchema = z.object({
  controls: z
    .array(
      z.object({
        id: z.string().regex(/^k\d+$/),
        kind: z.enum(["link", "button", "text", "select", "radio", "checkbox"]),
        label: z.string().max(200),
        type: z.string().max(40).catch(""),
        name: z.string().max(200),
        autocomplete: z.string().max(200),
        required: z.boolean(),
        filled: z.boolean(),
        options: z.array(z.string().max(200)).max(LIMITS.maxOptions),
        optionCount: z.number().int().nonnegative(),
      }),
    )
    .max(LIMITS.maxControls),
  cardFrame: z.boolean(),
});

export type CheckoutPageControls = z.infer<typeof checkoutControlsSchema>;
export type CheckoutControl = CheckoutPageControls["controls"][number];
