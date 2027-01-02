# Answering queries

One query: what is asked, who answers it, what it is linked to and what people say about it. The code
calls a query an issue.

- `issue-detail-view.tsx`: `IssueDetailView`, the whole query. It takes its parts as `banner`, `discussion` and `statusPanel`
- `issue-detail-skeleton.tsx`: `IssueDetailSkeleton`, while the query loads
- `issue-text-conflict.tsx`: `IssueTextConflict`, both texts when two people changed the title or the description at once
- `issue-detail-draft-store.ts`: `IssueDetailDraftStore`, what someone typed and has not saved yet
- `issue-comment-thread.tsx`: `IssueCommentThread`, what happened, the comments and a box to write one. What it can do is an `IssueCommentActions`, in `issue-comment-actions.ts`
- `issue-watch-control.tsx`: `IssueWatchControl`, who follows the query
- `issue-status-panel.tsx`: `IssueStatusPanel`, the fields every query has
- `issue-custom-column-field.tsx`: `IssueCustomColumnField`, a field that a workspace added
- `issue-relationship-rows.tsx`: `IssueRelationshipRows`, the queries it is linked to
- `issue-duplicate-banner.tsx`: `IssueDuplicateBanner`, for a query that was asked before
- `issue-markdown-field.tsx`, `issue-panel-link.tsx`: a text that turns into an editor, and a link in the side panel
- `issue-detail.ts`, `issue-feed.ts`, `issue-relationship.ts`, `issue-sheet-column-types.ts`: what a query, a comment, a link and a field look like

```tsx
<IssueCommentThread
  issueId="issue_1"
  items={items}
  actions={{
    writer: { id: "user_mina", name: "Mina Chen", avatarUrl: null },
    searchMentions,
    onOpenMention,
    images: { upload },
    onCreate: saveComment,
    onEdit: changeComment,
    onDelete: deleteComment,
    repositorySettingsLink: <a href="/settings/repositories" />,
  }}
/>
```

The package doesn't load or save anything, or know the app's addresses. In the app, `IssueDetailPanel`
does that for the query, and `WorkspaceIssueCommentThread`, `WorkspaceIssueWatchControl`,
`WorkspaceIssueStatusPanel` and `WorkspaceIssueRelationshipRows` for its parts.
