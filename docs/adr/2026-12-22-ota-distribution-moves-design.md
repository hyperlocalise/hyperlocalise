# Moving, rotating and revoking live OTA distributions (HL-1485, HL-1486, HL-1487)

**Status:** Accepted

## Context

An app reads a distribution from an address built into it: an origin plus a public hash. Until now a released distribution could not change destination, a rotation could leave old files behind without saying so, and a revoked distribution blocked the removal of its S3 destination forever.

## Decision

### Moving keeps the hash and changes only the origin

`moveOtaDistribution` (`src/lib/ota/release.ts`):

1. Takes the distribution's lock, the same one a publish takes.
2. Copies the live release **from the database**, not from the old bucket and not from the current drafts.
3. Reads every file back from the new store.
4. For a customer destination, reads the files again through the **public** base URL. A bucket we can write to may still not be public.
5. Switches `destination_id` and records the old address in `ota_retired_locations`, in one transaction.

Until step 5 the old address is the live one, so a failure at any step changes nothing for apps. The copy is then deleted, unless those keys are still served, for example because both destinations share a bucket.

The old files stay until a member deletes them, because installed apps still read them. They stop changing: a later release goes to the new address only.

The hosted origin serves any live hash from the database. A distribution moved away from it is therefore still readable there: the retired location keeps the release and manifest that were live at the move (`served_release_id`, `served_manifest`), so later releases and language changes do not reach the old address. Moves made before those columns existed serve the latest release. The files cannot be retired alone. Only a rotation or a revoke ends that address.

A distribution that was never released has no apps to move. Its destination is changed in settings.

### Retired locations

`ota_retired_locations` has a row per address a distribution has left, with the reason (`moved`, `rotated`, `revoked`), a copy of the bucket, name and base URL, and `cleaned_at`. The copy keeps the history readable after the destination is removed. A row without `cleaned_at` is what the page offers to clean up again.

### Rotation and revoke report cleanup apart from success

The database commit decides whether a rotation or revoke happened. Deleting old files and clearing the CDN cache come after, and their failure is reported as `cleanup: "incomplete"` or `cachePurge: "failed"`, never as a failed rotation. The client sends the hash it showed (`expectedHash`), so a repeated request answers `hash_already_rotated` instead of rotating twice.

A revoked distribution can be read, but every change answers `revoked`.

### Removing an S3 destination

go-svc counts active distributions again under a row lock on the destination. Active ones refuse the removal (`destination_in_use`). Revoked ones are detached (`destination_id` becomes null), and their releases and retired locations stay. A distribution saved at the same moment waits for that lock through its foreign key, so it either blocks the removal or is refused itself.

### Experiments follow the distribution

OFREP reads the hash and origin at evaluation time, so a move or rotation needs no change to an experiment. `metadata.ota.baseUrl` is new and set only for customer destinations. Clients that ignore it keep reading the hosted origin.

## Consequences

- After a move, two addresses can serve different releases until the old one is deleted.
- A destination's bucket cannot change while a live distribution, or files still to be cleaned up, are in it. Otherwise a later cleanup would look in the new bucket, find nothing and report success.
- A new public URL is checked against every live release before the destination is locked, then the lock confirms that the same releases are still live.
- A move back to an old address writes over the files apps still read there. It saves them first and puts them back if the move fails.
- A move holds the distribution's lock while it copies and checks, as a publish does. Copying first would let two moves write different releases over each other.
- Leftover files in a removed destination's bucket can only be deleted by its owner, because we no longer have the keys. The removal dialog says so.
