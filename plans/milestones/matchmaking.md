# Milestone: Matchmaking — people lane

*Part of the [Roadmap](../roadmap.md). Requirements: [requirements.md](../reference/requirements.md) · Vision: [vision.md](../vision.md). Non-authoritative working knowledge — trust the code when they diverge.*

**Tasks & status:** Track these in this repository's GitHub milestone and board. This doc holds only the why, the decisions, and the exit — never the task list.

## Why

People-discovery via **explicit intent** (FR-5, FR-27, FR-28). A member declares what they're looking for — `event team / project team / talent-gig` — plus a free-text note; everyone looking is browsable on a seeker board, filterable by type. This is the "find teammates" loop. **Priority: P1** — moved out of P0 by the [ruthless shrink](../roadmap.md) so we validate the Launchpad hero with real users first; it leads the matchmaking work when P1 opens.

## Scope

**People lane only.** A member is the one seeking; the board lists people. The mirror image — *karya* seeking contributors ("open to contributors", FR-34) — is **out of scope here** and lives in the [Karya openings](karya-openings.md) milestone. Both are P1 now, but the people lane leads; the two lanes reunite into one two-sided surface when the karya lane follows.

## Decisions

- Intent lives as `seeking_*` fields on the member's profile (alter `profiles`), not a new table — one active intent per member.
- `seekingType` is a closed vocabulary validated in code, not a pg enum (repo convention; see [retro](../archive/retro.txt)).
- **Presentation stays minimal — exactly what FR-5/27/28 call for**: an intent badge on the profile + a filterable seeker board. The [Cari Kolaborator mockups](../../apps/mockups/src/) are design *reference* for the UI tasks, not a blocking decision — their two-sided ambition belongs to [Karya openings](karya-openings.md).
- The existing AI-`matches` feature stays **untouched** this milestone; its keep/replace fate is decided in [Karya openings](karya-openings.md).

## Exit

A member sets an intent on their profile and another member finds them on the seeker board, filtered by type, end to end in the deployed app.
