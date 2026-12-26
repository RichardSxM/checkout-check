# 0002. Rationale: data model

The build spec is in [index.md](index.md). This file records why.

## Context

The scanner writes its results to files. The web app needs to keep them, for several agencies that must never see each other's clients.

These forces shape the choice:

- **Privacy.** A leak between agencies would end the product. It also falls under privacy law (GDPR), because the data holds names and email addresses.
- **Proof.** The regulator (ACM) wants proof that accessibility is maintained, and a client may ask who allowed a scan. Old results must stay explainable after a journey or permission changes.
- **Safety.** Filling in forms at a shop without permission is the most serious mistake the product can make, after placing an order.
- **Growth.** Reviews, reports, schedules and payments come later and must fit without rebuilding.
- **One person** builds and runs it, on a free Neon plan, without Docker.

Spec 0001 already fixes Neon, Drizzle, Better Auth and two layers of separation.

## Options considered

### Option 1: Shared tables, guarded by the database

All agencies share tables with an `agency_id`. The database hides rows of other agencies.

**Pros**:

- One migration for everyone, and it fits the free plan
- A bug in the app shows nothing instead of too much

**Cons**:

- Every query needs a transaction that names the agency
- Rules in the database are harder to debug than code

### Option 2: Shared tables, guarded only by the app

The same tables, but only the app's queries filter on the agency.

**Pros**:

- The least to build and the easiest to follow

**Cons**:

- One forgotten filter leaks a client's data, and nothing else stops it
- It goes against spec 0001

### Option 3: A separate schema or database per agency

Each agency gets its own set of tables.

**Pros**:

- The strongest separation, and deleting an agency is simple

**Cons**:

- Each change must run once per agency, and can fail halfway
- Schedules and the scan queue must search every agency
- Far too much upkeep for one person

## Rationale

Privacy decides between options 1 and 2, and the size of the team rules out option 3. Option 1 costs a transaction per action, which nobody will notice at about 10 scans a day.

Links include the agency because row rules do not check links. Without that, a row could still point to another agency's shop.

**Other choices, with the runner up:**

| Choice | Runner up | Why |
|---|---|---|
| Build the Slice 1 tables now | All tables at once | Later features are not designed yet, so their tables would be guesses |
| Each agency has its own shop record | One shared shop | A shared record would tell agencies about each other |
| New version per journey change | Copy the steps into each scan | Same proof, less repetition, and it shows who changed what |
| Findings and elements in one row | A row per element | The scanner reports them together, and a person reviews them together. A shop with many faults would give hundreds of rows |
| Text with a check | Postgres enums | A new value is a simple change |
| Permission state worked out when needed | A stored state | A stored one would be wrong the day after an end date |
| A lock on the shop | A stricter transaction level | Easier to follow, and no retries needed |
| Times (`archived_at`) and a real delete after 30 days | Hide forever | Client data must not stay longer than needed |
| PGlite plus a check on Neon | Neon for every test | Fast, works offline, and GitHub needs no database password. The check on Neon covers what PGlite cannot: real roles and two connections at once |

**A client who withdraws has said no**, so all scans stop. A date that passes is not a no, so scans without forms may continue, as they may for a shop without any permission. The block follows the address, because otherwise adding the shop again would undo the client's no.

**Update 2026-12-26: the block also follows the shop to a new address.** The [review](../../reviews/2026-12-26-feat-data-model.md) proved that a block could be lost by changing the address. The first version worked it out from permission rows, and those only know the address of the day they were recorded. It also compared permission numbers across shops, so a later withdrawal could be hidden by another shop's newer permission. A small table with blocked addresses solves both.

| Runner up | Why not |
|---|---|
| Add an ended permission for the new address | It would be a record of something the client never gave, in a table that serves as proof |
| Refuse to change the address of a blocked shop | A typing mistake could no longer be corrected, and the later withdrawal would still be hidden |
| Keep a list of every address a shop had | It gives no answer for a shop that was only blocked through its address |
| Also block the addresses from before the withdrawal | Another shop may use such an address by now, with a valid permission |

A cross check by another AI model found that a typing mistake could carry a block to a shop whose client never said no. That is why a shop that is not blocked cannot move to a blocked address.

## Evidence: trial on 2026-12-25

A small version of these rules ran in PGlite 0.6.4 (Postgres 19):

| Tried | Result |
|---|---|
| Enter your own agency through a database function | Works, and the setting stays for the rest of the transaction |
| Enter another agency | Refused |
| Read without an agency | No rows |
| Add a row for another agency | Refused by the row rules |
| Link to another agency's shop | Refused by the link |
| End a permission | Works |
| Change the name on a permission | Refused |
| Delete the account of the last owner | Refused |
| Delete a shop that has a permission and a scan | Everything below it is gone, the other agency keeps its shop |

After a cross check by another AI model, a second trial tried the repairs it led to:

| Tried | Result |
|---|---|
| Read without an agency on a used connection, plain comparison | Error, so the rule needs `nullif` |
| The same with `nullif` | No rows |
| A member adds a journey, with the extra rule | Refused, and an operator is allowed |
| A scan with another shop's journey | Refused by the link |
| Reopen an ended permission or a cancelled scan | Refused |
| Delete a person named on an ended permission and scan | Works, and only the person columns become empty |
| The app role deletes an agency | Refused |
| Delete or demote the last owner, also of a closed agency | Refused |
| Delete a whole agency for good, as the owner role | Everything below it is gone |
| One log row per hour, in local time and in UTC | Refused in local time, works in UTC |

The code of Better Auth 1.7.32 confirms that deleting an agency is on unless `disableOrganizationDeletion` is set.

Not tried: the order of the locks, Neon's real roles, and two connections at the same moment. The build plan covers both.
