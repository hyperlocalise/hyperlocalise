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
/**
 * Linking a website to a workspace. Each test has a domain of its own below website-mock.test:
 * docker/mock-gateway-e2e/dns.mjs answers for its DNS and docker/website-mock-e2e/server.mjs serves
 * its pages.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { addDomainDialogMessages as addMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/add-domain-dialog.messages";
import { domainResearchSharedMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-research-shared.messages";
import { domainsPageContentMessages as listMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domains-page-content.messages";
import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import {
  chooseMethod,
  chooseMethodAndMarkets,
  domainRow,
  expectNotLinked,
  finishLinking,
  newWebsiteDomain,
  openDomains,
  publishWebsite,
  readDomainClaims,
  setDnsRecords,
  startLinkingDomain,
} from "../helpers/domain-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const FRANCE = { id: "france-fr", label: "French (France)" };
const SPAIN = { id: "spain-es", label: "Spanish (Spain)" };
const FILE_PATH = "/.well-known/hyperlocalise-verification.txt";
const RECORD_PREFIX = "hyperlocalise-site-verification=";
/** A message of go-svc's, which the dialog shows as it is. */
const TAKEN = "This domain is already linked to another workspace.";

const homepage = (head = "") => ({
  body: `<!doctype html><html lang="en"><head><title>Shop</title>${head}</head><body>Shop</body></html>`,
});

async function signInWithDomains() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  await enableWorkspaceFlag(admin, "workspace-domains");
  await openDomains(page, admin);
  return { page, admin };
}

describe("linking a domain", () => {
  useE2eBrowser();

  // @journey connect.domain.dns
  it(
    "links a domain by a DNS record, which stays the same after a failed check, and makes its project",
    async () => {
      const { page } = await signInWithDomains();
      const domain = newWebsiteDomain();
      await publishWebsite(domain, { "/": homepage() });

      const first = await startLinkingDomain(page, `https://${domain.toUpperCase()}/`);
      await chooseMethod(first, "dns_txt");
      const [claim] = await readDomainClaims(domain);
      expect(claim).toMatchObject({ status: "pending_verification", projectId: null });
      const host = `_hyperlocalise-verify.${domain}`;
      const record = `${RECORD_PREFIX}${claim!.verificationToken}`;
      await first.getByText(host, { exact: true }).waitFor({ state: "visible" });
      await first.getByText(record, { exact: true }).waitFor({ state: "visible" });

      // Someone else's record does not prove anything.
      await chooseMethodAndMarkets(first, "dns_txt", [FRANCE.label, SPAIN.label]);
      await expectNotLinked(first, "DNS TXT record was not found.");
      await setDnsRecords(host, { txt: [`${RECORD_PREFIX}someone-else`] });
      await expectNotLinked(first, "DNS TXT record did not match the verification token.");
      expect((await readDomainClaims(domain))[0]).toMatchObject({ status: "failed" });

      // DNS is slow, so people come back later. The record they published must still be the one.
      await page.reload();
      await setDnsRecords(host, { txt: ["v=spf1 -all", record] });
      const second = await startLinkingDomain(page, domain);
      await chooseMethod(second, "dns_txt");
      await second.getByText(record, { exact: true }).waitFor({ state: "visible" });
      await chooseMethodAndMarkets(second, "dns_txt", [FRANCE.label, SPAIN.label]);
      await second.getByRole("button", { name: uiText(addMessages.createProject) }).click();
      await finishLinking(second);

      const row = domainRow(page, domain);
      await row.getByText(uiText(domainResearchSharedMessages.statusVerified)).waitFor();
      for (const { label } of [FRANCE, SPAIN]) {
        await row.getByText(label, { exact: true }).waitFor({ state: "visible" });
      }
      const claims = await readDomainClaims(domain);
      expect(claims).toHaveLength(1);
      expect(claims[0]).toMatchObject({
        id: claim!.id,
        status: "verified",
        verifiedMethod: "dns_txt",
        verifiedAt: expect.any(Date),
        marketIds: [FRANCE.id, SPAIN.id],
      });
      const [project] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, claims[0]!.projectId!));
      expect(project).toMatchObject({ name: domain, organizationId: claims[0]!.organizationId });

      // The same domain can't be added again.
      const third = await startLinkingDomain(page, domain);
      await third
        .getByRole("alert")
        .filter({ hasText: uiText(addMessages.duplicateDomain) })
        .first()
        .waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.domain.file
  it(
    "links a domain by a file that its website moved, and shows it to the project's team only",
    async () => {
      const { page, admin } = await signInWithDomains();
      const project = await provisionNativeProjectFixture(admin, "Hidden domain E2E");
      const teamId = await createTeam(
        project.organizationId,
        `Domain team ${randomUUID().slice(0, 8)}`,
      );
      await setProjectTeam(project.projectId, teamId);

      const domain = newWebsiteDomain();
      const elsewhere = newWebsiteDomain();
      const movedPath = "/files/verification.txt";
      const redirect = (location: string) => ({ status: 301, headers: { location } });
      await publishWebsite(domain, {
        "/": homepage(),
        [FILE_PATH]: redirect(`https://${elsewhere}${FILE_PATH}`),
      });

      const dialog = await startLinkingDomain(page, domain);
      await chooseMethod(dialog, "html_file");
      const [claim] = await readDomainClaims(domain);
      const token = claim!.verificationToken;
      await dialog.getByText(FILE_PATH, { exact: true }).waitFor({ state: "visible" });
      await dialog.getByText(token, { exact: true }).waitFor({ state: "visible" });
      await chooseMethodAndMarkets(dialog, "html_file", [FRANCE.label]);
      await dialog.getByRole("button", { name: uiText(addMessages.existingProject) }).click();
      await dialog
        .getByLabel(uiText(addMessages.existingProject), { exact: true })
        .selectOption({ label: project.projectName });

      // The file on a website of someone else proves nothing, even when this one leads there.
      await publishWebsite(elsewhere, { [FILE_PATH]: { body: token } });
      await expectNotLinked(dialog, "Verification file was not found.");
      await publishWebsite(domain, {
        [FILE_PATH]: redirect(movedPath),
        [movedPath]: { body: `${token}-old` },
      });
      await expectNotLinked(dialog, "Verification file contents did not match the token.");
      expect((await readDomainClaims(domain))[0]).toMatchObject({ status: "failed" });

      await publishWebsite(domain, {
        [FILE_PATH]: redirect(movedPath),
        [movedPath]: { headers: { "content-type": "text/plain" }, body: `${token}\n` },
      });
      await finishLinking(dialog);
      await domainRow(page, domain).waitFor({ state: "visible" });
      expect((await readDomainClaims(domain))[0]).toMatchObject({
        status: "verified",
        verifiedMethod: "html_file",
        projectId: project.projectId,
      });

      // Only people who can open the project see its domain.
      const outsider = await provisionWorkspaceMember(admin, "translator");
      const other = await openSecondBrowser(page);
      try {
        await loginAsIdentity(other.page, outsider);
        await openDomains(other.page, outsider);
        await other.page.getByText(uiText(listMessages.emptyTitle)).waitFor({ state: "visible" });
        await waitForSettledPage(other.page);
        expect(await other.page.getByText(domain).count()).toBe(0);
        // They may look, not link.
        expect(
          await other.page.getByRole("button", { name: uiText(listMessages.addDomain) }).count(),
        ).toBe(0);
      } finally {
        await other.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.domain.tag
  it(
    "links a domain by a tag in a long homepage, without a project",
    async () => {
      const { page } = await signInWithDomains();
      const domain = newWebsiteDomain();
      await publishWebsite(domain, { "/": homepage() });

      const dialog = await startLinkingDomain(page, domain);
      await chooseMethod(dialog, "meta_tag");
      const [claim] = await readDomainClaims(domain);
      const tag = `<meta name="hyperlocalise-site-verification" content="${claim!.verificationToken}" />`;
      await dialog.getByText(tag, { exact: true }).waitFor({ state: "visible" });
      await chooseMethodAndMarkets(dialog, "meta_tag", [FRANCE.label]);
      await dialog.getByRole("button", { name: uiText(addMessages.leaveUnassigned) }).click();
      await expectNotLinked(dialog, "Homepage meta tag did not match the verification token.");
      expect((await readDomainClaims(domain))[0]).toMatchObject({ status: "failed" });

      const { body } = homepage(tag);
      await publishWebsite(domain, {
        "/": { body: body.replace("</body>", `<p>${"Long page. ".repeat(60_000)}</p></body>`) },
      });
      await finishLinking(dialog);
      await domainRow(page, domain)
        .getByText(uiText(domainResearchSharedMessages.statusVerified))
        .waitFor({ state: "visible" });
      expect((await readDomainClaims(domain))[0]).toMatchObject({
        status: "verified",
        verifiedMethod: "meta_tag",
        projectId: null,
      });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("a domain that two workspaces want", () => {
  useE2eBrowser();

  // @journey connect.domain.taken
  it(
    "belongs to the workspace that proves it first",
    async () => {
      const { page } = await signInWithDomains();
      const domain = newWebsiteDomain();
      await publishWebsite(domain, { "/": homepage() });
      const host = `_hyperlocalise-verify.${domain}`;

      // Both start. The first one's record is in the DNS, and then the second one's too.
      const winner = await startLinkingDomain(page, domain);
      await chooseMethod(winner, "dns_txt");
      const other = await openSecondBrowser(page);
      try {
        const rival: EmulatorIdentity = await loginAsAdmin(other.page);
        await enableWorkspaceFlag(rival, "workspace-domains");
        await openDomains(other.page, rival);
        const loser = await startLinkingDomain(other.page, domain);
        await chooseMethod(loser, "dns_txt");
        const claims = await readDomainClaims(domain);
        expect(claims.map(({ status }) => status)).toEqual([
          "pending_verification",
          "pending_verification",
        ]);
        expect(claims[0]!.verificationToken).not.toBe(claims[1]!.verificationToken);
        await setDnsRecords(host, {
          txt: claims.map(({ verificationToken }) => `${RECORD_PREFIX}${verificationToken}`),
        });

        await chooseMethodAndMarkets(winner, "dns_txt", [FRANCE.label]);
        await winner.getByRole("button", { name: uiText(addMessages.leaveUnassigned) }).click();
        await finishLinking(winner);
        await domainRow(page, domain).waitFor({ state: "visible" });

        await chooseMethodAndMarkets(loser, "dns_txt", [FRANCE.label]);
        await expectNotLinked(loser, TAKEN);
        await other.page.reload();
        const again = await startLinkingDomain(other.page, domain);
        await again
          .getByRole("alert")
          .filter({ hasText: TAKEN })
          .first()
          .waitFor({ state: "visible" });

        const [won, lost] = await readDomainClaims(domain);
        expect(won).toMatchObject({ id: claims[0]!.id, status: "verified" });
        expect(lost).toMatchObject({ id: claims[1]!.id, verifiedAt: null, projectId: null });
        expect(lost!.status).not.toBe("verified");
        // No project was made for the domain that was not linked.
        expect(
          await db.$count(
            schema.projects,
            and(
              eq(schema.projects.organizationId, lost!.organizationId),
              eq(schema.projects.name, domain),
            ),
          ),
        ).toBe(0);
      } finally {
        await other.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
