"use client";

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
import type {
  MarketingFooterColumn,
  MarketingFooterLink,
} from "@/components/marketing/marketing-page-content";
import { BrandLogomark } from "@/components/brand/brand-logomark";
import Image from "next/image";
import Link from "next/link";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { marketingFooterMessages } from "./marketing-footer.messages";
import { marketingPageMessages } from "./marketing-page-content.messages";
import type { MarketingPageMessageKey } from "./marketing-page-content.messages";
import { productPageMessages } from "./product/product-page-content.messages";
import type { ProductMessageKey } from "./product/product-page-content.messages";
import { useCasePageMessages } from "./use-case/use-case-page-content.messages";
import type { UseCaseMessageKey } from "./use-case/use-case-page-content.messages";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { brandLogotypoDarkModeSvgSrc } from "@/lib/brand/brand-assets";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { Text } from "@/components/ui/typography";

const FOOTER_IMAGE_SRC = "/images/nasa-yZygONrUBe8-unsplash.jpg";

type MarketingFooterProps = {
  columns: MarketingFooterColumn[];
};

function FooterLinkLabel({
  label,
  labelKey,
  useCaseLabelKey,
  productLabelKey,
  message,
}: {
  label?: string;
  labelKey?: string;
  useCaseLabelKey?: UseCaseMessageKey;
  productLabelKey?: ProductMessageKey;
  message?: MessageDescriptor;
}) {
  if (message) {
    return <FormattedMessage {...message} />;
  }

  if (useCaseLabelKey) {
    return <FormattedMessage {...useCasePageMessages[useCaseLabelKey]} />;
  }

  if (productLabelKey) {
    return <FormattedMessage {...productPageMessages[productLabelKey]} />;
  }

  if (labelKey) {
    return <FormattedMessage {...marketingPageMessages[labelKey as MarketingPageMessageKey]} />;
  }

  return label;
}

const FOOTER_LINK_CLASS =
  "inline-flex items-center gap-2 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function FooterLinkContent({ link }: { link: MarketingFooterLink }) {
  return (
    <>
      <FooterLinkLabel
        label={link.label}
        labelKey={link.labelKey}
        message={link.message}
        productLabelKey={link.productLabelKey}
        useCaseLabelKey={link.useCaseLabelKey}
      />
      {link.isNew ? (
        <span className="rounded-full bg-primary-muted px-2 py-0.5 text-[0.7rem] font-semibold text-primary">
          <FormattedMessage {...marketingPageMessages.footerNewBadge} />
        </span>
      ) : null}
    </>
  );
}

function FooterLinkList({
  links,
  isExternalHref,
  locale,
}: {
  links: MarketingFooterLink[];
  isExternalHref: (href: string) => boolean;
  locale: AppLocale;
}) {
  return (
    <ul className="mt-5 space-y-3 text-sm text-muted-foreground">
      {links.map((link) => (
        <li key={link.href}>
          {isExternalHref(link.href) ? (
            <a
              className={FOOTER_LINK_CLASS}
              href={link.href}
              rel="noopener noreferrer"
              target="_blank"
            >
              <FooterLinkContent link={link} />
            </a>
          ) : (
            <Link className={FOOTER_LINK_CLASS} href={rewriteAppLocalePath(link.href, locale)}>
              <FooterLinkContent link={link} />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

export function MarketingFooter({ columns }: MarketingFooterProps) {
  const intl = useIntl();
  const locale = useAppLocale();
  const year = new Date().getFullYear();
  const isExternalHref = (href: string) =>
    href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:");

  return (
    <footer>
      <div className="flex size-9 items-center justify-center overflow-hidden rounded-full border border-border bg-muted">
        <BrandLogomark
          width={36}
          height={36}
          alt={intl.formatMessage(marketingFooterMessages.logoAlt)}
        />
      </div>

      <nav
        aria-label={intl.formatMessage(marketingFooterMessages.siteMapLabel)}
        className="mt-10 grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6"
      >
        {columns.map((column) => (
          <div key={column.titleKey ?? column.title}>
            <Text size="small" weight="semibold" tone="content">
              {column.titleHref ? (
                <Link
                  href={rewriteAppLocalePath(column.titleHref, locale)}
                  className={FOOTER_LINK_CLASS + " hover:underline"}
                >
                  <FooterLinkLabel labelKey={column.titleKey} label={column.title} />
                  <span aria-hidden>↗</span>
                </Link>
              ) : (
                <FooterLinkLabel labelKey={column.titleKey} label={column.title} />
              )}
            </Text>
            <FooterLinkList links={column.links} isExternalHref={isExternalHref} locale={locale} />
          </div>
        ))}
      </nav>

      <div className="mt-12 flex flex-col gap-2 border-t border-border pt-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <p>
          <FormattedMessage {...marketingFooterMessages.copyright} values={{ year }} />
        </p>
        <p>
          <FormattedMessage {...marketingFooterMessages.builtWithLove} />
        </p>
      </div>

      <div className="relative left-1/2 mt-16 w-screen -translate-x-1/2 overflow-hidden">
        <div className="relative h-[22rem] w-full sm:h-[28rem] lg:h-[36rem]">
          <Image
            src={FOOTER_IMAGE_SRC}
            alt={intl.formatMessage(marketingFooterMessages.footerImageAlt)}
            fill
            sizes="100vw"
            className="object-cover object-center"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-background to-transparent sm:h-28"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -left-10 -top-10 size-40 rounded-full bg-background/50 blur-2xl sm:size-56"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-background/50 blur-2xl sm:size-56"
          />
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-4 sm:px-8">
            <Image
              src={brandLogotypoDarkModeSvgSrc}
              alt={intl.formatMessage(marketingFooterMessages.brandWordmark)}
              width={1246}
              height={231}
              sizes="(max-width: 640px) 92vw, (max-width: 1024px) 78vw, 64rem"
              className="h-auto w-full max-w-[min(92vw,64rem)]"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
