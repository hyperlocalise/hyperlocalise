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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { CatSegmentQuestionsResponse } from "@/lib/go-svc/go-svc-cat-questions.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { ContentEditorStringQuestionsSection } from "@/packages/content-editor/describing-keys/string-questions";

import {
  useContentEditorStringQuestions,
  type ContentEditorStringQuestions,
} from "./content-editor-string-questions-context";

/** What this person asked about the string, for people who are here through a task. */
export function ContentEditorWorkspaceStringQuestions({ segmentId }: { segmentId?: string }) {
  const questions = useContentEditorStringQuestions();
  if (!questions || !segmentId) {
    return null;
  }
  // A half-written question is about the string it was started on.
  return <StringQuestions key={segmentId} questions={questions} segmentId={segmentId} />;
}

function StringQuestions({
  questions,
  segmentId,
}: {
  questions: ContentEditorStringQuestions;
  segmentId: string;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["content-editor-string-questions", ...questions.scope, segmentId];
  // The team answers while the translator works on, so coming back to the string looks again.
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => questions.load(segmentId, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: (count, error) => !isUnavailable(error) && count < 2,
  });
  const ask = useMutation({
    mutationFn: (text: string) => questions.ask(segmentId, text),
    onSuccess: async (question) => {
      // A load that started before the question was saved must not take it away again.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<CatSegmentQuestionsResponse>(queryKey, (current) => ({
        canAsk: true,
        questions: [question, ...(current?.questions ?? [])],
      }));
    },
  });

  const asked = query.data?.questions ?? [];
  if (isUnavailable(query.error) || (query.data && !query.data.canAsk && asked.length === 0)) {
    return null;
  }

  return (
    <ContentEditorStringQuestionsSection
      questions={asked}
      canAsk={query.data?.canAsk ?? false}
      isLoading={query.isPending}
      isLoadFailed={query.isError && !query.data}
      onReload={() => void query.refetch()}
      onAsk={ask.mutateAsync}
    />
  );
}

/** The string has no questions of its own, such as an image, or the service is older than this. */
function isUnavailable(error: unknown) {
  return error instanceof GoSvcClientError && error.status === 404;
}
