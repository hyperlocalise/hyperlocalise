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
import { http, HttpResponse } from "msw";

import type { TmsGlossariesResponse } from "@/lib/go-svc/go-svc-client.types";
import type { GlossaryImportInspection } from "@/packages/glossaries/exchanging-terms/glossary-exchange";
import type { GlossaryRunReport } from "@/packages/glossaries/exchanging-terms/glossary-exchange.fixture";

const GLOSSARY = "*/v1/orgs/:organizationSlug/glossaries/:glossaryId";
const UPLOAD_URL = "https://storage.example.test/glossary-import";

/** The routes the glossary import page and its review call. Add the glossary's own handlers. */
export function createGlossaryImportMswHandlers({
  inspection,
  report,
  tmsGlossaries = { connection: null, glossaries: [] },
  onPreview,
  onCommit,
}: {
  inspection?: GlossaryImportInspection;
  report?: GlossaryRunReport;
  tmsGlossaries?: TmsGlossariesResponse;
  onPreview?: (body: unknown) => void;
  onCommit?: () => void;
}) {
  const started = (reportId: string) =>
    HttpResponse.json({ reportId, operation: "import", status: "queued" }, { status: 202 });
  const startPreview = async ({ request }: { request: Request }) => {
    onPreview?.(await request.json());
    return started("run-preview");
  };
  return [
    http.post(`${GLOSSARY}/concepts/import/uploads`, () =>
      HttpResponse.json(
        {
          reportId: "run-upload",
          status: "upload_pending",
          upload: {
            url: UPLOAD_URL,
            method: "PUT",
            headers: {},
            expiresAt: "2026-08-19T12:15:00.000Z",
          },
        },
        { status: 201 },
      ),
    ),
    http.put(UPLOAD_URL, () => new HttpResponse(null, { status: 200 })),
    http.post(`${GLOSSARY}/import-reports/:reportId/inspect`, () =>
      inspection
        ? HttpResponse.json(inspection)
        : HttpResponse.json(
            { error: "glossary_import_file_empty", message: "The file has no rows" },
            { status: 422 },
          ),
    ),
    http.post(`${GLOSSARY}/concepts/import`, startPreview),
    http.post(`${GLOSSARY}/concepts/import/from-tms`, startPreview),
    http.post(`${GLOSSARY}/import-reports/:reportId/commit`, () => {
      onCommit?.();
      return started("run-import");
    }),
    http.get(`${GLOSSARY}/import-reports/:reportId`, () =>
      report
        ? HttpResponse.json(report)
        : HttpResponse.json({ error: "glossary_import_not_found" }, { status: 404 }),
    ),
    http.get("*/v1/orgs/:organizationSlug/tms/glossaries", () => HttpResponse.json(tmsGlossaries)),
  ];
}
