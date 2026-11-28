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
import { describe, expect, it } from "vite-plus/test";

import {
  buildIntegrationBreadcrumbJsonLd,
  buildIntegrationFaqJsonLd,
  buildIntegrationsIndexJsonLd,
  buildIntegrationWebPageJsonLd,
} from "@/components/marketing/integrations/integration-detail-json-ld";
import {
  getMarketingIntegrationBySlug,
  getMarketingIntegrations,
} from "@/components/marketing/integrations/integrations-page-content";

describe("integration detail JSON-LD", () => {
  it("builds FAQPage structured data from the same FAQ copy as the page", () => {
    const integration = getMarketingIntegrationBySlug("en", "github");
    expect(integration).not.toBeNull();

    const jsonLd = buildIntegrationFaqJsonLd("en", integration!);

    expect(jsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: "en",
    });
    expect(jsonLd?.mainEntity).toEqual(
      integration!.faqs.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    );
  });

  it("builds BreadcrumbList structured data for the integrations trail", () => {
    const integration = getMarketingIntegrationBySlug("en", "slack");
    expect(integration).not.toBeNull();

    expect(buildIntegrationBreadcrumbJsonLd("en", integration!)).toMatchObject({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Hyperlocalise",
          item: "https://www.hyperlocalise.com/en",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Integrations",
          item: "https://www.hyperlocalise.com/en/integrations",
        },
        {
          "@type": "ListItem",
          position: 3,
          name: "Slack",
          item: "https://www.hyperlocalise.com/en/integrations/slack",
        },
      ],
    });
  });

  it("builds a WebPage about the partner with Hyperlocalise as the main entity", () => {
    const integration = getMarketingIntegrationBySlug("en", "github");
    expect(integration).not.toBeNull();

    const jsonLd = buildIntegrationWebPageJsonLd("en", integration!);

    expect(jsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebPage",
      "@id": "https://www.hyperlocalise.com/en/integrations/github#webpage",
      url: "https://www.hyperlocalise.com/en/integrations/github",
      name: integration!.headline,
      inLanguage: "en",
      about: {
        "@type": "SoftwareApplication",
        name: "GitHub",
        url: "https://github.com",
        sameAs: "https://github.com",
      },
      mainEntity: {
        "@type": "SoftwareApplication",
        name: "Hyperlocalise",
        operatingSystem: "Cloud",
      },
    });
    expect(jsonLd.mainEntity).toHaveProperty("featureList", [
      expect.stringContaining("Repository sync"),
      expect.stringContaining("Localisation-aware PR review"),
      expect.stringContaining("Agent fix proposals"),
      expect.stringContaining("Automation triggers"),
    ]);
  });

  it("builds a CollectionPage that lists every marketed integration in order", () => {
    const integrations = getMarketingIntegrations("en");
    const jsonLd = buildIntegrationsIndexJsonLd("en", integrations);

    expect(jsonLd).toMatchObject({
      "@type": "CollectionPage",
      url: "https://www.hyperlocalise.com/en/integrations",
      name: "Localization integrations for code, TMS and CMS",
      mainEntity: { "@type": "ItemList", numberOfItems: integrations.length },
    });
    expect(jsonLd.mainEntity).toHaveProperty(
      "itemListElement",
      integrations.map((integration, index) =>
        expect.objectContaining({
          position: index + 1,
          name: integration.name,
          url: `https://www.hyperlocalise.com/en/integrations/${integration.slug}`,
        }),
      ),
    );
  });
});
