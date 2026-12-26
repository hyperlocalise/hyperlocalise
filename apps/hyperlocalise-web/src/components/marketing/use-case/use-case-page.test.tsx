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

import { existsSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createIntl, IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { marketingPageMessages } from "@/components/marketing/marketing-page-content.messages";

import { UseCaseDirectory } from "./use-case-directory";
import { UseCasePage } from "./use-case-page";
import { useCasePages, useCasePagesBySlug, type UseCasePageContent } from "./use-case-page-content";
import { useCaseStoriesBySlug } from "./use-case-stories";

vi.mock("@/components/marketing/marketing-footer", () => ({ MarketingFooter: () => null }));

const intl = createIntl({ locale: "en", messages: {} });

function renderPage(page: UseCasePageContent, messages: Record<string, string> = {}) {
  return render(
    <IntlProvider locale="en" messages={messages}>
      <UseCasePage
        page={page}
        faqItems={[{ question: "Question", answer: "Answer" }]}
        faqHeading="FAQ"
        faqSubheading="Subtitle"
        lang="en"
      />
    </IntlProvider>,
  );
}

describe("Use case designs", () => {
  it.each(useCasePages)("renders the existing story and local artwork for $slug", (page) => {
    const story = useCaseStoriesBySlug[page.slug];
    const { container } = renderPage(page);
    expect(screen.getByRole("link", { name: "Use cases" })).toHaveAttribute(
      "href",
      "/en/use-cases",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      intl.formatMessage(story.hero.headline),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveAttribute("data-slot", "title");
    expect(existsSync(join(process.cwd(), "public", page.scene))).toBe(true);
    expect(container.querySelector("img")?.getAttribute("src")).toContain(
      encodeURIComponent(page.scene),
    );
    expect(screen.getByRole("button", { name: "Question" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Answer")).toBeVisible();
    expect(story.scenario.events).toHaveLength(story.guide.steps.length);
    for (const step of story.guide.steps) {
      expect(screen.getByText(intl.formatMessage(step.title))).toBeInTheDocument();
    }
  });

  it("uses translated descriptors and selects the corresponding example", async () => {
    const user = userEvent.setup();
    const page = useCasePagesBySlug["marketing-localisation"];
    const story = useCaseStoriesBySlug[page.slug];
    renderPage(page, {
      [String(story.hero.headline.id)]: "Translated headline",
      [String(story.scenario.events[1].title.id)]: "Translated example",
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Translated headline");
    await user.click(screen.getByText(intl.formatMessage(story.guide.steps[1].title)));
    expect(screen.getByText("Translated example")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "de-DE" }));
    expect(screen.getByRole("button", { name: "de-DE" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Use case directory", () => {
  it("lists each story once and links to its localized page", () => {
    const messages = {
      [String(marketingPageMessages.footerUseCasesTitle.id)]: "Cas d’utilisation",
      [String(useCaseStoriesBySlug["marketing-localisation"].hero.headline.id)]:
        "Campagne traduite",
    };
    const { container } = render(
      <IntlProvider locale="fr-FR" defaultLocale="fr-FR" messages={messages}>
        <UseCaseDirectory />
      </IntlProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Cas d’utilisation" })).toHaveAttribute(
      "data-slot",
      "title",
    );
    expect(screen.getAllByRole("list")).toHaveLength(4);
    const links = screen.getAllByRole("listitem").map((row) => within(row).getByRole("link"));
    expect(links).toHaveLength(useCasePages.length);
    expect(new Set(links.map((link) => link.getAttribute("href")))).toEqual(
      new Set(useCasePages.map((page) => `/fr-FR/use-cases/${page.slug}`)),
    );
    expect(links[0]).toHaveTextContent("Campagne traduite");
    expect(
      container
        .querySelector('a[href="/fr-FR/use-cases/marketing-localisation"] img')
        ?.getAttribute("src"),
    ).toContain(encodeURIComponent("/images/scenes/woodblock-japan.webp"));
  });
});
