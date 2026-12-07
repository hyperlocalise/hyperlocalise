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
import type { HomepageFaqItem } from "@/components/marketing/homepage-faq-content";
import { getIntlShape } from "@/lib/app-i18n/intl";

// Inline descriptors so the Iris route (a Server Component) can build these.
export function getIrisFaqItems(locale: string): HomepageFaqItem[] {
  const intl = getIntlShape(locale);

  return [
    {
      question: intl.formatMessage({
        defaultMessage: "Is Hyperlocalise for Mac free?",
        id: "Gnmbi90/Y4",
        description: "Iris page FAQ question about price",
      }),
      answer: intl.formatMessage({
        defaultMessage:
          "Hyperlocalise for Mac is free to download and install. Generating images, video and audio uses AI credit, which paid plans include from $20 a month. The pricing page lists the rate for every model.",
        id: "/uHBs00JTR",
        description: "Iris page FAQ answer about price",
      }),
    },
    {
      question: intl.formatMessage({
        defaultMessage: "Which Macs are supported?",
        id: "iNZEU9F7an",
        description: "Iris page FAQ question about supported Macs",
      }),
      answer: intl.formatMessage({
        defaultMessage:
          "Hyperlocalise for Mac has builds for Apple Silicon Macs (M1 and later) and Intel Macs. The main download button gives you the Apple Silicon build. Use the menu beside it for the Intel build.",
        id: "1TgY3uEAnu",
        description: "Iris page FAQ answer about supported Macs",
      }),
    },
    {
      question: intl.formatMessage({
        defaultMessage: "Is there a Windows or Linux version?",
        id: "xXdEvsjNEO",
        description: "Iris page FAQ question about Windows and Linux support",
      }),
      answer: intl.formatMessage({
        defaultMessage:
          "Not yet. The desktop app is Mac only for now. You can still localise text, websites and apps in the Hyperlocalise web app from any browser.",
        id: "eRajrGkYYr",
        description: "Iris page FAQ answer about Windows and Linux support",
      }),
    },
    {
      question: intl.formatMessage({
        defaultMessage: "Which AI models does Iris use?",
        id: "CbqHZiFcRJ",
        description: "Iris page FAQ question about the AI models behind Iris",
      }),
      answer: intl.formatMessage({
        defaultMessage:
          "Iris runs image, video, voice and audio models from several AI vendors. The pricing page lists every model Iris can run and what each one costs.",
        id: "kBpQcdptW3",
        description: "Iris page FAQ answer about the AI models behind Iris",
      }),
    },
    {
      question: intl.formatMessage({
        defaultMessage: "How do I install Hyperlocalise for Mac?",
        id: "T9lzW/8Ixx",
        description: "Iris page FAQ question about installing the Mac app",
      }),
      answer: intl.formatMessage({
        defaultMessage:
          "Download the app, open the file from your Downloads folder, then drag Hyperlocalise into Applications. The app updates itself when a new version ships.",
        id: "j8v4KY/f+p",
        description: "Iris page FAQ answer about installing the Mac app",
      }),
    },
  ];
}
