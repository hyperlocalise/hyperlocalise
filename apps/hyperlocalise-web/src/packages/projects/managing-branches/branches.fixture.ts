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
import type { BranchPerson, ProjectBranch } from "./project-branch";

const lena: BranchPerson = { id: "user_lena", name: "Lena Fischer" };
const hana: BranchPerson = { id: "user_hana", name: "Hana Sato" };

const mainBranchId = "11111111-1111-4111-8111-111111111111";
const featureBranchId = "22222222-2222-4222-8222-222222222222";
const releaseBranchId = "33333333-3333-4333-8333-333333333333";

function createProjectBranch(overrides: Partial<ProjectBranch>): ProjectBranch {
  return {
    id: mainBranchId,
    name: "main",
    title: null,
    isDefault: true,
    isProtected: false,
    status: "active",
    fileCount: 12,
    keyCount: 86,
    baseBranchId: null,
    lastSyncedAt: null,
    mergedAt: null,
    createdBy: hana,
    ...overrides,
  };
}

export const projectBranchesMainFixture = createProjectBranch({});

export const projectBranchesFeatureFixture = createProjectBranch({
  id: featureBranchId,
  name: "feature-checkout",
  title: "Checkout",
  baseBranchId: mainBranchId,
  createdBy: lena,
  isDefault: false,
  fileCount: 14,
  keyCount: 91,
});

export const projectBranchesProtectedFixture = createProjectBranch({
  id: featureBranchId,
  name: "feature-checkout",
  title: "Checkout",
  baseBranchId: mainBranchId,
  createdBy: lena,
  isDefault: false,
  isProtected: true,
  fileCount: 14,
  keyCount: 91,
});

/** Made from the feature branch, which can't be merged before this one. */
export const projectBranchesChildFixture = createProjectBranch({
  id: "44444444-4444-4444-8444-444444444444",
  name: "feature-apple-pay",
  title: "Apple Pay",
  baseBranchId: featureBranchId,
  createdBy: hana,
  isDefault: false,
  fileCount: 15,
  keyCount: 97,
  lastSyncedAt: "2026-12-20T09:30:00.000Z",
});

export const projectBranchesMergedFixture = createProjectBranch({
  id: releaseBranchId,
  name: "release-ios",
  title: "iOS release",
  baseBranchId: mainBranchId,
  createdBy: lena,
  isDefault: false,
  status: "merged",
  mergedAt: "2026-12-16T09:30:00.000Z",
  fileCount: 0,
  keyCount: 0,
});

export const projectBranchesFixture: ProjectBranch[] = [
  projectBranchesMainFixture,
  projectBranchesFeatureFixture,
];

export const projectBranchesWithHistoryFixture: ProjectBranch[] = [
  projectBranchesMainFixture,
  projectBranchesFeatureFixture,
  projectBranchesMergedFixture,
];

export const nativeProjectBranchOptionsFixture = [
  { name: "main", title: null as string | null },
  { name: "feature-checkout", title: "Feature checkout" },
];

/** Branches made from a branch, and merged ones. */
export const projectBranchesTreeFixture: ProjectBranch[] = [
  createProjectBranch({ isProtected: true, fileCount: 48, keyCount: 2_316 }),
  projectBranchesMergedFixture,
  projectBranchesFeatureFixture,
  projectBranchesChildFixture,
  createProjectBranch({
    id: "55555555-5555-4555-8555-555555555555",
    name: "campaign/winter-sale-2027",
    title: "Winter sale",
    baseBranchId: mainBranchId,
    createdBy: { id: "user_otto", name: "Otto Klein" },
    isDefault: false,
    fileCount: 50,
    keyCount: 2_329,
    lastSyncedAt: "2026-12-19T09:30:00.000Z",
  }),
];

/**
 * The longest and oddest values that the server takes: names of 128 and titles of 256 characters,
 * people without a name or a picture, a parent that is gone, and many branches made from one.
 */
export const projectBranchesWorstCaseFixture: ProjectBranch[] = [
  createProjectBranch({
    isProtected: true,
    fileCount: 12_480,
    keyCount: 1_284_331,
    createdBy: {
      id: "user_1",
      name: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    },
  }),
  createProjectBranch({
    id: "worst_long",
    name: "feature/PROJ-20418-localisation-des-pages-de-paiement-et-de-livraison-pour-toutes-les-boutiques-europeennes-avant-les-soldes-dhiver",
    title:
      "Donaudampfschifffahrtsgesellschaftskapitän: neue Zahlungs- und Lieferseiten für alle europäischen Geschäfte vor dem Winterschlussverkauf, einschließlich Rückgabe, Umtausch, Geschenkgutscheine und der Hinweise zur Barrierefreiheit",
    baseBranchId: mainBranchId,
    isDefault: false,
    isProtected: true,
    fileCount: 1,
    keyCount: 1,
    lastSyncedAt: "2019-12-31T23:59:59.000Z",
    createdBy: { id: "user_2", name: "Aleksandra Wiśniewska-Kowalczyk" },
  }),
  createProjectBranch({
    id: "worst_short",
    name: "x",
    title: "🎄",
    baseBranchId: "worst_long",
    isDefault: false,
    fileCount: 0,
    keyCount: 0,
    createdBy: { id: "user_3", name: "Jo" },
  }),
  createProjectBranch({
    id: "worst_arabic",
    name: "release/ar-2.0",
    title: "إصدار تطبيق الهاتف 2.0 (تجريبي)",
    baseBranchId: "gone",
    isDefault: false,
    createdBy: null,
  }),
  createProjectBranch({
    id: "worst_japanese",
    name: "campaign/winter",
    title: "冬のセールと年末年始の配送についてのお知らせページを全店舗向けに更新するためのブランチ",
    baseBranchId: "worst_long",
    isDefault: false,
    createdBy: { id: "user_4", name: "ณัฐวุฒิ พงษ์สุวรรณ" },
  }),
  ...Array.from({ length: 9 }, (_, index) =>
    createProjectBranch({
      id: `worst_child_${index}`,
      name: `hotfix/checkout-${index + 1}`,
      baseBranchId: "worst_long",
      isDefault: false,
      createdBy: hana,
    }),
  ),
  ...Array.from({ length: 6 }, (_, index) =>
    createProjectBranch({
      id: `worst_deep_${index}`,
      name: `level-${index + 3}/pricing-page-experiment`,
      baseBranchId: index === 0 ? "worst_short" : `worst_deep_${index - 1}`,
      isDefault: false,
      createdBy: hana,
    }),
  ),
  createProjectBranch({
    id: "worst_merged",
    name: "legacy_import.2019-08-14_final-FINAL_v2",
    baseBranchId: mainBranchId,
    isDefault: false,
    isProtected: true,
    status: "merged",
    lastSyncedAt: "2026-12-20T09:30:00.000Z",
  }),
];
