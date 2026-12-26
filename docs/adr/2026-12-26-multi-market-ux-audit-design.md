# Multi-market UX audit

## Status

Accepted, behind the workspace flag `workspace-ux-audit` (off by default). This is the first part: a check of a site's public pages. What comes later is listed at the end.

## Context

A site can be translated well and still lose visitors from a market: prices in the wrong currency, a form that refuses their address, no word on delivery to them. The localisation audit reads a site's code and text once, from one place. It can't show what a visitor in Japan and a visitor in Brazil each see.

## Decision

A workspace runs an audit of one public website for 1 to 16 markets. A market is a country, with the language its visitors most often ask for. Any country can be chosen.

For each market, we open the site from that country, keep a picture and the visible text of up to 6 pages, each at a desktop and a phone width, and have AI name what gets in the way of a visitor from there. One audit runs at a time in a workspace.

### What a visit may do

- On a site that the workspace hasn't verified, it reads public pages. It sends no form, signs in nowhere, and opens no cart, checkout or account page.
- **Guest checkout is offered only for a site that the workspace has verified.** It isn't built yet, so the page doesn't offer it.
- It never gets around a block. Tilion can answer a site's challenges by itself, so audits turn that off (`cdp_observe: false`). After a block, we ask that site for nothing more from that market, and the report says that it was blocked.
- Before a page is opened, and again where it ended up, the address must be a public one.

### Where a visit comes from

All visits use Tilion. It has regions of its own only in the United States, Germany and Singapore. For every other country we ask for a home connection there (`residential` with `geo`). If Tilion can't confirm the country (`geo_applied`), the market is shown as not checked. We never show another country's results under its name.

### Problems and scores

The model gets the pictures and a numbered list of the visible elements, and answers with an element's number. The mark on a picture is therefore where the browser drew that element, not where a model guessed. A problem that names no element or page we saw is dropped, and so is one that the model is unsure of. Page text is treated as data, because a site can contain instructions.

Impact and confidence give a problem its priority and a market its score. Ease only orders problems of the same priority. A market that wasn't checked completely gets no score.

### The work

- go-svc owns the audits: start, read, cancel, and market suggestions from the site's own language links. It checks the flag, the role, and that the workspace may use AI.
- The web app runs the workflow, because the browser and AI code is there. A visit and its judging are two steps: a failed judging can run again without opening the site again. A visit never runs twice.
- Up to three markets are visited at a time. One that fails doesn't stop the others.
- Pictures are stored files of the workspace.
- AI use is billed as one agent run and its tokens for each market, with the source `ux_audit`. What Tilion costs isn't metered yet.

## Consequences

- An audit gives an opinion with its evidence, not a measurement. Two runs can differ.
- A phone's width isn't a phone: a site that sends phones other pages shows its desktop ones.
- We don't know which countries Tilion can serve until we ask for them.

## Later

Guest checkout for verified sites, checking one market again, dismissing a problem, making an issue of it, comparing with a market where the page works, a weekly repeat, and the cost before a run.
