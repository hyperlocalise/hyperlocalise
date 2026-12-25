# Tracking usage

Which experiments use a shared audience or flag, and what that means for changing or deleting it.

- `usage.ts`: `HyperlabUsage`, and how to read it from an item or from a refused request
- `experiment-list.tsx`: `ExperimentList` and `ExperimentProjects`
- `audience-usage-table.tsx`: `AudienceUsageTable`, the experiments with the parts that use the audience
- `delete-shared-item.tsx`: `DeleteSharedItem`, the Delete button and its question. An item in use
  can't be deleted, so it says where it is used
