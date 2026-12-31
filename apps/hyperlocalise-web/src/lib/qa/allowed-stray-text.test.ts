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
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { allowedStrayText } from "./allowed-stray-text";
import { findMustFixViolations } from "./qa-must-fix-check";

const projectFixture = createProjectTestFixture();
afterEach(() => projectFixture.cleanup());

describe("allowedStrayText", () => {
  it("allows glossary terms and the writing systems of the instructions", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    await db
      .update(schema.projects)
      .set({ sourceLocale: "en", translationContext: "Write the city as 서울." })
      .where(eq(schema.projects.id, project.id));
    const [glossary] = await db
      .insert(schema.glossaries)
      .values({ organizationId: organization.id, name: "Brands", sourceLocale: "en" })
      .returning();
    await db.insert(schema.projectGlossaries).values({
      organizationId: organization.id,
      projectId: project.id,
      glossaryId: glossary!.id,
    });
    const [concept] = await db
      .insert(schema.glossaryConcepts)
      .values({ glossaryId: glossary!.id, primaryTerm: "Muji" })
      .returning();
    for (const [locale, term] of [
      ["en", "Muji"],
      ["fr", "無印良品"],
    ] as const) {
      await db.insert(schema.glossaryTerms).values({
        glossaryId: glossary!.id,
        conceptId: concept!.id,
        locale,
        term,
        sourceTerm: term,
        targetTerm: term,
        reviewStatus: "approved",
      });
    }

    const texts = ["Acheter 無印良品", "Aller à 서울", "Charger 加载"];
    const violations = await findMustFixViolations(
      {
        mustFixTypes: new Set(["stray_text"]),
        targetLocale: "fr",
        isAllowedStrayText: allowedStrayText({
          organizationId: organization.id,
          projectId: project.id,
        }),
        rows: texts.map((targetText) => ({
          sourceText: "Hello",
          targetText,
          sourcePath: "a.json",
        })),
      },
      async () => ({
        checks: [{ id: "qa-stray-text", category: "qa", status: "warn", message: "Stray" }],
      }),
    );
    expect([...violations.keys()]).toEqual([2]);
  });
});
