# TIME_SPACE_COMPLEXITY.md

**Project:** PayProof — Smart Invoice Verification
**Status:** Mandatory engineering standard.

This document governs performance, algorithmic complexity, data volume, and
resource budgets. Its purpose is to stop two failure modes that are equally
expensive:

1. **Premature optimisation** — complexity added for a load that does not exist.
2. **Deferred disasters** — an N+1 query or unbounded list that silently becomes
   the reason the product cannot scale.

The rule is: **measure, state the budget, then optimise the thing that exceeds
it.** Never optimise by intuition, and never ship an unbounded operation.

---# PAYPROOF — TIME AND SPACE COMPLEXITY ENGINEERING STANDARDS

**File:** TIME_SPACE_COMPLEXITY.md  
**Classification:** Mandatory performance and scalability standard  
**Initial scale target:** 10,000+ users  
**Architecture goal:** Efficient, maintainable and horizontally scalable application.

---

## 1. MISSION

Every feature must be designed with performance and scalability in mind.

PayProof must not be built around assumptions that only a handful of users will access it.

The architecture should support growth without requiring unnecessary rewrites.

The coding agent must consider:

- Time complexity.
- Space complexity.
- Database query complexity.
- Network overhead.
- Memory consumption.
- CPU consumption.
- Concurrent requests.
- Database connection usage.
- External API latency.
- Caching opportunities.

Performance must be measured, not assumed.

---

## 2. COMPLEXITY ANALYSIS REQUIREMENT

Before implementing algorithms or data-processing operations, consider their time and space complexity.

Use Big O notation where appropriate.

Examples:

| Operation                     | Preferred complexity                       |
| ----------------------------- | ------------------------------------------ |
| Indexed lookup                | O(log n) or better, depending on structure |
| Hash-based lookup             | Expected O(1)                              |
| Array traversal               | O(n)                                       |
| Sorting                       | O(n log n)                                 |
| Nested full-array comparisons | Avoid unnecessary O(n²)                    |
| Paginated retrieval           | Bounded result processing                  |

Do not optimize solely for Big O notation.

Real-world performance also depends on constants, query plans, data size, network latency and workload characteristics.

---

## 3. DATABASE PERFORMANCE

PostgreSQL must be designed carefully.

### Indexing

Create indexes for frequently queried fields, including appropriate combinations of:

- User IDs.
- Business IDs.
- Business slugs.
- Email addresses.
- Invoice identifiers.
- Wallet addresses and chain identifiers.
- Transaction hashes.
- API key identifiers.

Use unique indexes where uniqueness is required.

Do not create indexes indiscriminately.

Every index has storage and write-performance costs.

### Query optimization

- Avoid N+1 queries.
- Avoid unnecessary full-table scans.
- Select only required columns.
- Use database-level filtering.
- Use appropriate joins.
- Use transactions carefully.
- Review expensive query plans.
- Avoid loading entire collections into application memory.

Use PostgreSQL `EXPLAIN` and, where appropriate, `EXPLAIN ANALYZE` to investigate expensive queries.

### Pagination

Never return unlimited collections by default.

Use bounded pagination.

Prefer cursor-based pagination for large or frequently changing datasets where appropriate.

Set documented maximum page sizes.

---

## 4. FRONTEND PERFORMANCE

The frontend must remain responsive as data grows.

Requirements:

- Lazy-load appropriate routes.
- Split large bundles.
- Avoid unnecessary component re-renders.
- Avoid excessive global state.
- Use server-state caching appropriately.
- Debounce expensive search operations where useful.
- Paginate large tables.
- Avoid loading unnecessary assets.
- Optimize images.
- Use accessible loading states.
- Avoid expensive synchronous operations on the main thread.

Do not add memoization everywhere.

Use React memoization only when it addresses a measured or reasonably identified performance problem.

---

## 5. BACKEND PERFORMANCE

- Use asynchronous I/O appropriately.
- Avoid blocking operations.
- Keep request handlers focused.
- Avoid expensive calculations inside frequently executed request paths.
- Reuse database connections through a managed connection pool.
- Set sensible request timeouts.
- Limit request body sizes.
- Avoid unnecessary external API calls.
- Cache suitable read-heavy data.
- Keep logs efficient.
- Avoid loading large datasets into memory.

Do not create uncontrolled background jobs.

Long-running operations should be designed with appropriate queues or background workers when required.

---

## 6. MEMORY MANAGEMENT

- Avoid retaining large objects unnecessarily.
- Avoid unbounded arrays and maps.
- Stream large files when appropriate.
- Release resources.
- Avoid unnecessary duplicated data.
- Avoid memory-heavy transformations.
- Monitor process memory.
- Investigate memory leaks.

Never implement unbounded in-memory caching.

All caches must have an appropriate size or expiration policy.

---

## 7. API PERFORMANCE

Every API endpoint should have:

- Defined input limits.
- Bounded response sizes.
- Appropriate pagination.
- Predictable response structures.
- Sensible timeout behavior.
- Efficient database access.
- Appropriate rate limits.

Avoid repeated expensive operations for identical requests where caching is safe.

Never cache sensitive user-specific information across authorization boundaries.

---

## 8. SCALABILITY TARGETS

The initial design must support a path towards:

- 10,000 registered users.
- Multiple concurrent business accounts.
- Growing invoice records.
- Growing wallet records.
- External API consumers.
- Increased verification requests.
- Increased database activity.

These are architectural targets, not claims that the first deployment has been load-tested for that capacity.

The agent must not promise that 10,000 concurrent users can be supported without actual performance testing.

### Initial performance objectives

Use these as provisional targets, to be validated through benchmarking:

| Metric                         | Initial objective            |
| ------------------------------ | ---------------------------- |
| Standard API latency           | p95 under 300 ms             |
| Dashboard data response        | p95 under 500 ms             |
| Lightweight indexed lookups    | Avoid unnecessary full scans |
| Error rate under expected load | Below 1%                     |
| Memory usage                   | Stable under sustained load  |
| Database connections           | Bounded and monitored        |

Measure backend processing separately from blockchain RPC and other external network latency.

---

## 9. LOAD TESTING

Use a suitable maintained load-testing tool such as k6 or an equivalent verified tool.

Test:

1. User registration.
2. Login.
3. Business retrieval.
4. Business creation.
5. Dashboard data loading.
6. API verification endpoints when available.
7. Concurrent authenticated requests.

Test gradually at multiple load levels.

Identify:

- Response latency.
- Throughput.
- Error rate.
- CPU utilization.
- Memory usage.
- Database connection saturation.
- Slow queries.
- Bottlenecks.

Never increase load recklessly against production infrastructure.

---

## 10. CACHING STRATEGY

Caching should be introduced only when useful.

Potential caching targets:

- Public business profiles.
- Public verification results with carefully controlled freshness.
- Static assets.
- Public configuration.

Do not cache:

- Authentication secrets.
- Private business information across users.
- Revocation-sensitive information without reliable invalidation.
- Payment states without appropriate freshness guarantees.

Use Redis only when justified by actual architectural requirements.

Do not introduce infrastructure merely because a large application might eventually need it.

---

## 11. SCALABILITY ARCHITECTURE

Maintain clear separation between:

- Frontend.
- API server.
- Database.
- Blockchain integration.
- Background processing.
- Developer API.

The system should allow application servers to scale horizontally.

Avoid storing session state exclusively in application-server memory.

Use a shared, appropriately secured session store when needed.

Use database pooling and appropriate infrastructure limits.

Design background operations to be retryable and idempotent.

---

## 12. PERFORMANCE REVIEW CHECKLIST

Before accepting a feature, ask:

- What is the algorithmic complexity?
- Does the implementation process more data than necessary?
- Are database queries indexed appropriately?
- Can this create an N+1 problem?
- Is memory usage bounded?
- Are API responses paginated?
- Can concurrent requests cause contention?
- Are external calls blocking unnecessarily?
- Is caching useful?
- Has the relevant behavior been measured?

Document significant performance decisions.

---

## 13. AI CODING AGENT INSTRUCTION

Do not write inefficient code merely because it works for small datasets.

For every significant feature:

1. Identify computationally expensive operations.
2. Assess time and space complexity.
3. Review database queries.
4. Consider expected data growth.
5. Prevent unbounded processing.
6. Add pagination where appropriate.
7. Test performance when the operation is performance-sensitive.
8. Document important trade-offs.

Avoid premature optimization, but never ignore obvious scalability problems.

**Every feature must be reasonably efficient for its intended workload and designed with future growth in mind.**

**END OF TIME AND SPACE COMPLEXITY STANDARDS**

## 1. Performance budgets

These are release gates for Phase One. They are measured, not estimated.

### Backend (server-side, excluding network)

| Operation class                                                 | p95 target | Hard ceiling |
| --------------------------------------------------------------- | ---------- | ------------ |
| Health check                                                    | ≤ 10 ms    | 50 ms        |
| Authenticated single-record read (`/me`, `GET /businesses/:id`) | ≤ 50 ms    | 150 ms       |
| Write with one transaction (create business, register)          | ≤ 150 ms   | 400 ms       |
| Paginated list (≤ 50 rows)                                      | ≤ 100 ms   | 300 ms       |
| Argon2id login (hashing is intentionally slow)                  | ≤ 400 ms   | 800 ms       |

Measured against a local PostgreSQL with ≥ 1,000 users and ≥ 5,000 businesses.
If the dataset is smaller, say so in the PR rather than claiming the budget.

### Frontend

| Metric                                         | Budget                               |
| ---------------------------------------------- | ------------------------------------ |
| Initial JS bundle (gzipped, authenticated app) | ≤ 200 KB                             |
| Public landing page JS (gzipped)               | ≤ 120 KB                             |
| Route-level chunk added by a single feature    | ≤ 60 KB                              |
| LCP on a mid-range laptop, local build         | ≤ 2.5 s                              |
| INP                                            | ≤ 200 ms                             |
| CLS                                            | ≤ 0.1                                |
| Any single API call the UI blocks on           | ≤ 1 s before a loading state appears |

Budgets are checked with `vite build` output plus Lighthouse (see
`RESEARCH_AND_BROWSER_GUIDELINES.md` §5). A budget breach is a merge blocker
unless the PR records why the budget is wrong.

---

## 2. Algorithmic complexity rules

### 2.1 Complexity must be known, not discovered

Any function operating on a collection must have a stated complexity when:

- the collection is unbounded (database rows, request bodies, user input), or
- the function is called per-row (inside a loop over data), or
- the function is on a hot path (render, request handler).

A one-line comment is sufficient:

```ts
// O(n) over page size (≤ 100), n = invoices for this business
```

### 2.2 Forbidden patterns

| Pattern                                                          | Why                               | Replace with                                                        |
| ---------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------- |
| Nested loop over two unbounded lists                             | O(n·m) blow-up                    | Index/map lookup — O(n+m)                                           |
| `Array.find` / `.includes` inside a loop                         | O(n²) hidden in readable code     | `Map`/`Set` built once                                              |
| `await` inside `for`/`forEach` over rows                         | N+1 queries, serialised latency   | Single query with `in`, or `Promise.all` with a bounded concurrency |
| Loading a full table then filtering in JS                        | Memory + transfer cost            | Filter in SQL with an index                                         |
| `SELECT *` equivalent (full record fetch) then discarding fields | Waste and accidental leakage      | Explicit `select`                                                   |
| Recursion without a depth bound                                  | Stack overflow on hostile input   | Iteration or explicit depth cap                                     |
| Sorting an unbounded list in the app layer                       | O(n log n) in the wrong tier      | `ORDER BY` in SQL with an index                                     |
| Regex with nested quantifiers over user input                    | Catastrophic backtracking (ReDoS) | Anchored, bounded patterns; test adversarial input                  |

### 2.3 Target complexities

- Lookup by identifier: **O(1)** via primary key or unique index.
- Membership/authorization check: **O(1)** — a single indexed query, not a scan.
- List endpoints: **O(k)** where `k` = page size, regardless of table size.
- Counting: use SQL `COUNT`, never `array.length` of a fetched table.
- Deduplication: `Set`, never `filter` + `indexOf`.

If a handler is O(n) in total table size rather than page size, it does not ship.

---

## 3. Database performance

### 3.1 Query discipline

1. **No N+1.** If a response needs related rows, fetch them in the same query
   (`include`/`select`) or in one batched query. A loop containing a Prisma call
   is a defect.
2. Every `where` clause on a non-trivial table must be covered by an index.
   Prisma relations are indexed by default only on the FK side — verify the
   actual index set, do not assume.
3. Every list endpoint is **paginated**. Unpaginated collection endpoints are
   forbidden, including "small" ones — they are small until they are not.
   - Default page size 20, maximum 100, enforced server-side.
   - Pagination is deterministic: always `ORDER BY` a unique, stable column
     (add `id` as a tiebreaker to `createdAt`).
4. Use `select` to fetch only needed columns. Never return a full record to be
   trimmed later — that is how `passwordHash` escapes.
5. Prefer a single round trip over three. Measure with query logging enabled
   during development.

### 3.2 Index requirements (Phase One)

| Table            | Index                         | Reason                      |
| ---------------- | ----------------------------- | --------------------------- |
| `User`           | unique `email`                | login, uniqueness           |
| `Business`       | unique `slug`                 | routing, uniqueness         |
| `BusinessMember` | unique `(userId, businessId)` | one membership per pair     |
| `BusinessMember` | `(businessId, role)`          | member listing, role checks |
| `BusinessMember` | `userId`                      | "my businesses" listing     |

Any new query pattern added to a feature requires the matching index in the same
PR, or a documented reason it is unnecessary.

### 3.3 Transactions

- Multi-row writes that must be atomic use `prisma.$transaction`.
- Keep transactions **short**: no HTTP calls, no email sends, no hashing inside a
  transaction. Argon2 inside a transaction holds a connection for 300 ms.
- Never nest interactive transactions.

### 3.4 Connection management

- One Prisma client per process, exported from a single module. Instantiating a
  client per request exhausts connections under trivial load.
- Pool size is configured explicitly and documented in `.env.example`.

---

## 4. Space and memory

1. **Never load an unbounded result set into memory.** If a background task must
   process many rows, page through them in batches (≤ 500).
2. Stream or batch file/CSV work; do not `readFile` a user upload into a string.
3. Bound request body size at the HTTP layer (e.g. `1mb` for JSON) — an unbounded
   body is a trivial memory-exhaustion vector.
4. Bound in-memory caches with a maximum entry count and a TTL. An unbounded
   `Map` used as a cache is a memory leak with extra steps.
5. Frontend: virtualise lists over ~200 rendered rows; never render an unbounded
   list from the API.
6. Avoid duplicating large payloads between layers (fetch → state → derived
   state) without a reason.

---

## 5. Caching

- **Do not cache before measuring.** Phase One should have no application-level
  cache unless a measured budget is missed.
- When caching is introduced: state the key, the TTL, the invalidation trigger,
  and the acceptable staleness. All four, in the PR.
- Never cache authorization decisions across users. Never cache a response that
  varies by caller unless the caller is part of the key.
- HTTP caching for static assets: content-hashed filenames, `immutable`,
  long `max-age`. HTML: `no-cache`.

---

## 6. Concurrency and time

- All I/O is `async`; no synchronous FS or crypto calls in a request path.
- Parallelise independent awaits (`Promise.all`), but bound concurrency for
  fan-out over many items (≤ 10 concurrent) to avoid exhausting the pool.
- Every outbound network call has a timeout. An unbounded `fetch` hangs a request
  forever and is a denial-of-service vector.
- Any retry is bounded, backed off, and idempotent. Never retry a non-idempotent
  write without an idempotency key.
- Timestamps are stored in UTC; formatting happens at the presentation edge.

---

## 7. Frontend performance rules

1. Route-level code splitting. The dashboard must not ship the landing page.
2. No barrel-file imports that pull an entire feature into an unrelated chunk.
3. Memoise only measured re-render problems — `useMemo`/`useCallback` everywhere
   is itself a cost. Justify non-trivial memoisation.
4. TanStack Query owns server state: set sensible `staleTime`, avoid refetch
   storms, and do not mirror server data into global client state.
5. Images: explicit dimensions (prevents CLS), modern formats, `loading="lazy"`
   below the fold.
6. Fonts: self-host or preconnect; `font-display: swap`; subset. No layout shift
   from late-loading fonts.
7. Animations: transform/opacity only. No animating layout properties.
8. No synchronous work in render. No fetching in render.

---

## 8. Measurement protocol

Performance claims require evidence. In the PR:

1. **State the operation and the budget** it must meet (from §1).
2. **State the dataset** used (row counts, device, build type).
3. **Record the measurement**: `EXPLAIN ANALYZE` output for queries; timing
   middleware or a benchmark for handlers; `vite build` sizes; Lighthouse report
   for pages.
4. If a budget is missed: say so explicitly, and either fix it in the PR or open
   a tracked follow-up with the measured number. **Do not omit the number.**

A performance claim without a measurement is treated as unverified and blocks
merge when it is used to justify complexity.

---

## 9. Review checklist

- [ ] Every new query has a supporting index, or a documented reason it does not.
- [ ] No N+1: no ORM call inside a loop.
- [ ] Every collection endpoint is paginated with a server-enforced maximum.
- [ ] No unbounded in-memory collection, cache, or request body.
- [ ] Every outbound network call has a timeout.
- [ ] Complexity of anything operating on unbounded input is stated.
- [ ] No premature abstraction or cache without a measured need.
- [ ] Bundle budget respected; new dependency justified by size and value.
- [ ] Measurements recorded where a performance claim is made.

---

## 10. The one-sentence rule

**Ship the simplest correct implementation that meets a stated, measured budget —
and never ship an operation whose cost grows with data you did not bound.**
