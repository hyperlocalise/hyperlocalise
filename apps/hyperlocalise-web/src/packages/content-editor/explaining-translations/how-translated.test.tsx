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
// @vitest-environment happy-dom

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { HowTranslated } from "./how-translated";
import { howTranslated, MISSED_TERM } from "./how-translated.fixture";

const show = (how: Parameters<typeof HowTranslated>[0]["how"], contextActions?: ReactNode) =>
  render(
    <IntlProvider locale="en" timeZone="UTC">
      <HowTranslated
        how={how}
        sourceLocale="en-US"
        targetLocale="vi"
        contextActions={contextActions}
      />
    </IntlProvider>,
  ).container;

describe("HowTranslated", () => {
  it("names the term AI missed, and lists what AI was given", () => {
    const panel = show(MISSED_TERM);
    expect(panel).toHaveTextContent("GPT-6 Luna, Dec 26, 2026, 2:14 PM");
    expect(panel).toHaveTextContent("Check “review”");
    expect(panel).toHaveTextContent("AI was asked twice.");
    expect(panel).toHaveTextContent("2 of 3 used");
    expect(screen.getByRole("heading", { name: "TM matches shown to AI" })).toBeVisible();
    expect(panel).toHaveTextContent("Version 3, must follow");
    expect(panel).toHaveTextContent("Job description: “New dashboard, release 4.2”");
  });

  it("offers ways to add context when AI had only the text", () => {
    const panel = show(howTranslated({ checks: ["text_only"] }), <button>Find context</button>);
    expect(panel).toHaveTextContent("AI had only the text");
    expect(screen.getByRole("button", { name: "Find context" })).toBeVisible();
  });

  it("says who changed AI's text, and what AI wrote", () => {
    const panel = show(
      howTranslated({
        origin: "machine_post_edited",
        originalText: "Chép nguồn",
        edit: { name: "Linh Tran", at: "2026-12-27T09:02:00Z" },
      }),
    );
    expect(panel).toHaveTextContent("AI, edited");
    expect(panel).toHaveTextContent("Changed by Linh Tran, Dec 27, 2026, 9:02 AM");
    expect(panel).toHaveTextContent("its own version, “Chép nguồn”");
  });

  it("says when what AI used wasn't saved, without calling it a problem", () => {
    const panel = show(howTranslated({ saved: false, model: null }));
    expect(panel).toHaveTextContent("What AI used wasn't saved for this translation.");
    expect(panel.querySelector('[data-slot="alert"]')).toBeNull();
  });

  it("doesn't claim AI for a memory match", () => {
    const panel = show(howTranslated({ origin: "memory", model: null, memoryMatchPercent: 97 }));
    expect(panel).toHaveTextContent("Translation memory");
    expect(panel).toHaveTextContent("97%");
    expect(panel).toHaveTextContent("No AI used");
  });
});
