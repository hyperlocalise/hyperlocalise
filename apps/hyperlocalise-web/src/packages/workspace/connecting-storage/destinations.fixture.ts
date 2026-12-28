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
import type { StorageDestination, UsedDistribution } from "./destinations";

export const cdnDestinationsFixture: (StorageDestination & {
  createdAt: string;
  updatedAt: string;
})[] = [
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

export const usedDistributionsFixture: UsedDistribution[] = [
  ["Mobile JSON", "Mobile app", 3],
  ["Storefront-checkout-and-returns-production-eu-west", "Webshop and customer account area", 41],
  ["Kiosk", "In-store", null],
].map(([name, projectName, sequence], index) => ({
  id: `dist_${index}`,
  name: String(name),
  projectId: `project_${index}`,
  projectName: String(projectName),
  revokedAt: null,
  lastReleaseSequence: sequence === null ? null : Number(sequence),
  lastReleasedAt: sequence === null ? null : "2026-12-01T09:00:00.000Z",
  publicHash: String(index).repeat(32),
  experimentNames: [],
}));
