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
import type { CdnDestination } from "@/lib/go-svc/go-svc-settings-api";

export const cdnDestinationsFixture: CdnDestination[] = [
  {
    id: "88888888-8888-4888-8888-888888888888",
    name: "Customer CDN",
    bucket: "acme-ota-prod",
    region: "eu-west-1",
    endpoint: null,
    publicBaseUrl: "https://cdn.example.com",
    usePathStyle: true,
    maskedSecretSuffix: "••••MPLE",
    validationStatus: "valid",
    validationMessage: null,
    lastValidatedAt: "2026-11-01T09:00:00.000Z",
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
  },
];
