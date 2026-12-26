# Refreshing memories

A translation memory of a connected TMS: how fresh it is, why it can't be changed here, and what to do when it could
not be read.

- `provider-memory-status.tsx`: `ProviderMemoryStatus`, the lines under the memory's header, and
  `ProviderMemoryEntries`, in place of the entries of a memory that is read live
- `provider-memory.ts`: `ProviderMemoryFreshness` and `MemoryReadFailure`

```tsx
<ProviderMemoryStatus
  provider="Crowdin"
  externalUrl={memory.externalUrl}
  freshness={freshness}
  onRefresh={refresh}
  reconnectLink={<Link href="/integrations" />}
/>
```

The app reads the memory and says why that failed, in `memory-freshness.ts`.
