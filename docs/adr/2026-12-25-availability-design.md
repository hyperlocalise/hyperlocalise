# Say when you are away or have time

## Status

Accepted.

## Context

Translators, and the freelancers of an agency, had no place to say that they are on holiday or could take on more work. Automatic assignment gave tasks to people who were away, where they lay until someone noticed. Whoever gave out a task by hand had to ask first.

## Decision

- `user_availability_periods` holds periods of `away` or `has_time`, from a first to a last day, both included. They may overlap; being away then wins.
- A period belongs to the account, not to a membership. A freelancer works for several workspaces and is away for all of them at once.
- The row keeps the time zone the person was in when they said it, so a day starts and ends where they are.
- Automatic assignment leaves out who is away today. When nobody is left, the task opens to claim and the managers are told, as before when nobody could take it. Someone who is away can still claim a task, and keeps the tasks they have.
- **Pick assignee** in a workflow skips them too, unless everyone listed is away. Then it picks as before, because stopping the workflow would hold up more than one task.
- Having time only breaks a tie: between equally busy people, `least_busy` picks who has time. It changes nothing for taking turns or for the first in the list.
- Giving a task by hand to someone who is away is allowed. The lists of people show a badge from two weeks before, and the person choosing decides.
- Only the person sets their own days, on **My Jobs**, which is the one page every linguist can open. Vendors cannot open Settings.

## Consequences

- The rule for which periods last today lives twice: `loadAvailability` in Go, for the lists of people, and `loadAvailabilityNow` in the web app, for assignment.
- Everyone who can see a workspace's member list can see when a member is away. The dialog says so. It does not ask for a reason.
- People from Crowdin have no availability here.
- The public API, the MCP tools and Iris do not show or change it yet. There are no hours per day, and managers cannot set it for others.
