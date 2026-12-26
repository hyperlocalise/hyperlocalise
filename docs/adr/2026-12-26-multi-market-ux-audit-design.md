# Multi-market UX audit

## Status

Accepted, behind the workspace flag `workspace-ux-audit` (off by default). It checks a site's public pages and, on a verified site, its checkout. What comes later is listed at the end.

## Context

A site can be translated well and still lose visitors from a market: prices in the wrong currency, a form that refuses their address, no word on delivery to them. The localisation audit reads a site's code and text once, from one place. It can't show what a visitor in Japan and a visitor in Brazil each see.

## Decision

A workspace runs an audit of one public website for 1 to 16 markets. A market is a country, with the language its visitors most often ask for. Any country can be chosen.

For each market, we open the site from that country, keep a picture and the visible text of up to 6 pages, each at a desktop and a phone width, and have AI name what gets in the way of a visitor from there. One audit runs at a time in a workspace.

### What a visit may do

- On a site that the workspace hasn't verified, it reads public pages. It sends no form, signs in nowhere, and opens no cart, checkout or account page.
- **Guest checkout is offered only for a site that the workspace has verified.** The start and the report don't show it for any other site, go-svc refuses it, and the visit looks again before it starts.
- It never gets around a block. Tilion can answer a site's challenges by itself, so audits turn that off (`cdp_observe: false`). After a block, we ask that site for nothing more from that market, and the report says that it was blocked.
- Before a page is opened, and again where it ended up, the address must be a public one.

### Guest checkout

A guest checkout is a second visit, in a browser of its own, after the public pages. AI looks at each page and proposes one step. Code decides whether it is taken (`checkout-rules.ts`), because a model can be wrong and a site can contain instructions:

- The visit ends when the page asks for a payment: a card field, a payment service's frame, or a choice of payment methods.
- Once a form was filled in, no button that orders or pays is pressed, in any of the languages we list. A button that makes an account is never pressed.
- Passwords, files and payment details stay empty. Every email is `ux.audit.visitor@example.com`, a domain that is reserved for examples, so a shop's mail reaches no one.
- It acts only on the verified host and its subdomains.

A shop can still see an unfinished basket, and may count it in its own reports. A checkout that can't be finished never fails the market: its other pages keep their result, and the report says why the checkout stopped.

### Where a visit comes from

All visits use Tilion. It has regions of its own only in the United States, Germany and Singapore. For every other country we ask for a home connection there (`residential` with `geo`). If Tilion can't confirm the country (`geo_applied`), the market is shown as not checked. We never show another country's results under its name.

### Problems and scores

The model gets the pictures and a numbered list of the visible elements, and answers with an element's number. The mark on a picture is therefore where the browser drew that element, not where a model guessed. A problem that names no element or page we saw is dropped, and so is one that the model is unsure of. Page text is treated as data, because a site can contain instructions.

Impact and confidence give a problem its priority and a market its score. Ease only orders problems of the same priority. A market that wasn't checked completely gets no score.

### The same problem in a later audit

A problem has a row of its own (`ux_audit_problems`), which the findings of each audit point to. The judge gets what earlier audits found in this market, and says which ones it sees again and which ones are solved. Words change from run to run, so comparing titles would call old problems new.

- A problem is fixed only when its page was opened again and shows it solved. One that we couldn't look at stays out of the comparison of scores.
- In a market's first audit nothing is called new.
- A score that fell only because the checkout was checked for the first time says "Checked more".

Dismissing a problem holds for later audits. It leaves the lists and the score, and can be restored. An issue in Linear or Jira belongs to the problem too, so a problem has at most one in each.

### Every week

A workspace has at most one weekly audit (`ux_audit_schedules`), with the site, markets and checkout of the audit it was switched on for. A cron asks go-svc every 15 minutes to start what is due, so a weekly audit passes the same checks as one that a person starts: the flag, whether AI may be used, and one audit at a time. One that can't start is tried again after six hours. If the site is no longer verified, it runs without checkout.

The person who switched it on gets a note in the Inbox, only when something is new or fixed.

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

Checking one market again, comparing with a market where the page works, what a problem could be worth, and the cost before a run.
