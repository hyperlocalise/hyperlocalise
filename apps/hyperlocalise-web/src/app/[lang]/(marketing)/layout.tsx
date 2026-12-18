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
import type { Metadata } from "next";

import { JsonLd } from "@/components/seo/json-ld";
import { buildOrganizationJsonLd } from "@/components/seo/organization-json-ld";
import { INDEXABLE_ROBOTS } from "@/lib/seo/robots-metadata";

import Navbar from "./_components/navbar";
import { marketingPrerenderLocales } from "./prerender-locales";

export const metadata: Metadata = {
  robots: INDEXABLE_ROBOTS,
};

export function generateStaticParams() {
  return marketingPrerenderLocales().map((lang) => ({ lang }));
}

type MarketingLayoutProps = {
  children: React.ReactNode;
};

export default function MarketingLayout({ children }: MarketingLayoutProps) {
  const organizationJsonLd = buildOrganizationJsonLd();

  return (
    <>
      <JsonLd data={organizationJsonLd} />
      <Navbar />
      <main>{children}</main>
    </>
  );
}
