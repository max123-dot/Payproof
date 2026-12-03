# PAYPROOF — CODE REVIEW AND QUALITY ASSURANCE POLICY

**File:** CODE_REVIEW.md  
**Classification:** Mandatory engineering quality standard  
**Applies to:** Every new file, modified file, dependency and implementation stage.

---

## 1. MISSION

PayProof must maintain a high standard of correctness, maintainability, security and reliability.

No code should be accepted simply because it appears to work.

Every implementation must be inspected, tested and reviewed.

The coding agent is responsible for reviewing its own changes before presenting them as complete.

---

## 2. BEFORE IMPLEMENTATION

Before writing code:

1. Inspect existing implementation.
2. Understand relevant dependencies.
3. Identify affected modules.
4. Review existing conventions.
5. Identify expected behavior.
6. Identify edge cases.
7. Identify possible regressions.
8. Define relevant tests.

Never assume that an existing implementation is correct.

Do not overwrite working functionality without justification.

---

## 3. CODE CORRECTNESS

Every implementation must be reviewed for:

- Incorrect logic.
- Invalid assumptions.
- Incorrect data types.
- Null and undefined handling.
- Boundary conditions.
- Race conditions.
- Incorrect asynchronous behavior.
- Resource leaks.
- Error handling.
- Data consistency.
- Unexpected side effects.

Do not use `any` indiscriminately in TypeScript.

Avoid unsafe type assertions.

Use explicit types and runtime validation for untrusted data.

---

## 4. CODE QUALITY

Maintain:

- Clear naming.
- Small, focused functions.
- Appropriate abstractions.
- Consistent formatting.
- Separation of concerns.
- Reusable components.
- Minimal duplication.
- Documented complex logic.
- Predictable error handling.

Avoid:

- Giant components.
- God functions.
- Unnecessary abstractions.
- Deeply nested conditionals.
- Dead code.
- Unused imports.
- Unused dependencies.
- Unexplained magic numbers.
- Hidden side effects.

Do not over-engineer simple features.

---

## 5. FRONTEND REVIEW

Review:

- Component behavior.
- Form validation.
- Accessibility.
- Responsive layouts.
- Navigation.
- Loading states.
- Error states.
- Empty states.
- API integration.
- State management.
- Rendering performance.
- Browser console errors.

Verify important user journeys manually and through automated tests.

---

## 6. BACKEND REVIEW

Review:

- Input validation.
- Authentication.
- Authorization.
- Database access.
- Transactions.
- Error handling.
- API response consistency.
- Rate limiting.
- Logging.
- Pagination.
- Performance.
- Security boundaries.

Test negative cases, not just successful requests.

---

## 7. DATABASE REVIEW

Review:

- Schema correctness.
- Relationships.
- Foreign keys.
- Unique constraints.
- Indexes.
- Migration safety.
- Data consistency.
- Transaction boundaries.
- Deletion behavior.
- Query performance.

Never silently make destructive schema changes.

---

## 8. DEPENDENCY REVIEW

Before adding or updating a dependency:

- Verify its official source.
- Verify its current maintained status.
- Check recent releases.
- Check known security vulnerabilities.
- Check compatibility.
- Check whether it is necessary.
- Inspect its license where relevant.
- Review transitive dependencies.

Do not use abandoned or known-vulnerable packages without an explicit, justified exception.

Use the package manager's lockfile to ensure reproducible installations.

Do not automatically choose the newest major version without compatibility verification.

---

## 9. MANDATORY QUALITY CHECKS

Run the relevant checks before accepting a change.

### Static checks

- TypeScript type checking.
- ESLint.
- Formatting checks.
- Build verification.
- Unused-code checks where configured.

### Automated tests

- Unit tests.
- Integration tests.
- Component tests.
- API tests.
- Authorization tests.
- Regression tests.

### Security checks

- Dependency audit.
- Secret scanning.
- Static security analysis.
- Relevant security tests.

### Performance checks

- Database query review.
- Performance-sensitive algorithm review.
- Load testing when appropriate.

A check must only be reported as passed if it was actually executed and passed.

If a tool is unavailable, explicitly report that limitation.

---

## 10. LINE-BY-LINE REVIEW REQUIREMENT

Every changed file must receive a deliberate review.

The agent must inspect:

1. Imports.
2. Types.
3. Function signatures.
4. Inputs.
5. Outputs.
6. Validation.
7. Error paths.
8. Database interactions.
9. Authentication boundaries.
10. Authorization boundaries.
11. Security-sensitive operations.
12. Resource management.
13. Performance implications.
14. Tests.

Review the surrounding code as well as the changed lines.

A small code change can introduce a vulnerability through its interaction with existing functionality.

---

## 11. NO FALSE COMPLETION CLAIMS

Never claim:

- Tests passed when they were not run.
- Security checks passed when they were not run.
- A feature is complete when it is only a UI mockup.
- An endpoint works when it has not been tested.
- A dependency is safe without checking.
- A production integration exists when only a testnet implementation exists.

Use accurate implementation statuses:

- NOT_STARTED
- IN_PROGRESS
- IMPLEMENTED
- TESTED
- BLOCKED
- NEEDS_REVIEW

---

## 12. DEFINITION OF DONE

A task is complete only when:

- Requirements are implemented.
- Code follows project conventions.
- Type checks pass.
- Relevant tests pass.
- Relevant security checks are completed.
- No known critical or high-severity issue remains unresolved.
- Relevant performance implications are considered.
- Documentation is updated.
- No unrelated regressions are introduced.
- Remaining limitations are disclosed.

---

## 13. CHANGE REPORT

After every development stage, provide:

### Implementation summary

What was created or modified?

### Files changed

List the relevant files.

### Tests executed

List actual commands and results.

### Security review

Describe security-sensitive changes and findings.

### Performance review

Describe important performance decisions.

### Outstanding issues

List anything incomplete, blocked or needing further investigation.

### Next step

Identify the next implementation milestone.

---

## 14. AI CODING AGENT INSTRUCTION

Act as a strict senior engineer reviewing your own work.

Do not defend incorrect code.

Do not ignore errors to preserve progress.

Do not conceal incomplete functionality.

When an issue is found:

1. Explain the problem.
2. Identify its impact.
3. Correct the implementation.
4. Run relevant tests again.
5. Report the result.

The objective is not to produce the largest amount of code.

The objective is to produce correct, secure, maintainable and reliable software.

**END OF CODE REVIEW POLICY**

# CODE_REVIEW.md

**Project:** PayProof — Smart Invoice Verification
**Status:** Mandatory engineering standard.

Code review is the last line of defence before a defect becomes a liability. On a
financial product, "it works on my machine" is not a review outcome. This
document defines what review means here, who does it, what blocks a merge, and
how disagreement is resolved.

---

## 1. Principles

1. **Review the design, not only the diff.** A correct implementation of the
   wrong design is a rejected change.
2. **Small changes review well.** A change that cannot be read in one sitting
   cannot be reviewed properly — split it.
3. **Evidence over opinion.** Every blocking comment cites a rule in
   `SECURITY.md`, `TIME_SPACE_COMPLEXITY.md`, this file, the implementation plan,
   or a reproducible observation.
4. **Comments are about the code.** Never about the author.
5. **Approval means "I would ship this."** Not "I skimmed it." If you are unsure,
   the answer is "not yet".

---

## 2. Change size

| Size                   | Guideline                                           |
| ---------------------- | --------------------------------------------------- |
| Ideal                  | ≤ 400 changed lines, one purpose                    |
| Acceptable             | ≤ 800 lines, still one purpose                      |
| Requires justification | > 800 lines                                         |
| Forbidden              | Mixed refactor + feature + formatting in one change |

Mechanical churn (formatting, renames, moves) is a **separate commit** from
behavioural change. Reviewers must be able to see behaviour through the diff.

---

## 3. Definition of Done

A change is reviewable only when **all** of the following are true. If any is
missing, the reviewer returns it without a line-by-line read.

- [ ] The change does one thing and says what it is in the description.
- [ ] It builds and type-checks with `strict` on, zero errors, zero `any` added
      without justification.
- [ ] Lint passes with no new suppressions (`eslint-disable` needs a reason and a
      scope).
- [ ] Tests exist for the new behaviour, **including the failure and
      unauthorized paths**.
- [ ] All tests pass; no skipped or `.only` tests committed.
- [ ] No `console.log` left in application code (structured logger only).
- [ ] No commented-out code, no `TODO` without an owner and an issue.
- [ ] No mock presented as production functionality.
- [ ] Docs updated where behaviour, config, or endpoints changed.
- [ ] Security and performance checklists completed (see §5, §6).
- [ ] Migrations included and reversible where feasible.
- [ ] `.env.example` updated for any new configuration.

---

## 4. What the author owes the reviewer

A PR description containing:

1. **What** changed and **why** (link the plan stage / requirement).
2. **How it was verified** — the commands run and their result.
3. **Risk** — what could break, and what was not tested.
4. **Screenshots** for any UI change, at mobile and desktop widths.
5. **Open questions**, stated explicitly rather than hidden in the diff.
6. **Follow-ups** deliberately deferred, with a reason.

A PR with no description is returned unread. The author is the first reviewer of
their own code — read the full diff before requesting review.

---

## 5. Security review checklist (mandatory, every PR)

- [ ] No secrets, keys, or credentials in the diff or in logs.
- [ ] All external input validated server-side; nothing from the body is written
      to the database unfiltered.
- [ ] Every new route has explicit authentication **and** authorization.
- [ ] Object access is resolved from the database, never from a client-supplied
      owner/member ID.
- [ ] Unauthorized access returns `404`, not `403`, for non-public resources.
- [ ] Errors handled — no empty catch, no swallowed promise rejection.
- [ ] Client-facing errors contain no stack traces, SQL, or internal identifiers.
- [ ] Responses use explicit mappers; no `passwordHash`, no internal fields.
- [ ] Rate limiting present on new unauthenticated or email-sending endpoints.
- [ ] No new dependency with unresolved critical/high advisories.
- [ ] No Phase One prohibition violated (blockchain, wallet keys, card data,
      auth bypass, debug endpoint).

---

## 6. Performance review checklist

- [ ] No ORM call inside a loop (N+1).
- [ ] New query patterns have supporting indexes.
- [ ] Collection endpoints are paginated with a server-enforced maximum.
- [ ] No unbounded in-memory collection, cache, or request body.
- [ ] Outbound calls have timeouts; retries are bounded and idempotent.
- [ ] Bundle budget respected; new dependency justified.
- [ ] Performance claims include a measurement.

---

## 7. Code quality review checklist

**Structure**

- [ ] Follows the modular layout in the implementation plan; new folders are
      justified.
- [ ] Separation of concerns: routes handle HTTP, services handle logic, data
      access is not in components, presentation is not in queries.
- [ ] Reuses existing components and helpers; no near-duplicate of something
      already in the codebase.
- [ ] No premature abstraction — no interface with one implementation and no
      foreseeable second.

**Naming and clarity**

- [ ] Names describe intent (`verificationStatus`, not `status2`).
- [ ] Functions do what their name says and nothing more.
- [ ] No boolean parameter soup; no three-level-deep callbacks.
- [ ] Magic numbers and strings extracted to named constants.

**Types**

- [ ] No `any`, no `as` casts that silence a real mismatch, no non-null `!` used
      to bypass a genuine possibility of null.
- [ ] Discriminated unions for state that has variants (loading/error/empty).
- [ ] Shared types live in one place; the client does not redefine server
      contracts by hand.

**Error handling**

- [ ] Errors propagate or are handled — never ignored.
- [ ] User-facing messages are actionable and non-technical.
- [ ] Failure states have UI, not a blank screen.
- [ ] Async code cannot produce an unhandled rejection.

**Testing**

- [ ] Tests assert behaviour, not implementation details.
- [ ] Failure paths and authorization denials are covered.
- [ ] No test depends on another test's state or on execution order.
- [ ] No arbitrary `sleep` used to fix a race — fix the race.

**Frontend specifics**

- [ ] Loading, empty, and error states all implemented.
- [ ] Form fields have associated labels; errors are announced, not colour-only.
- [ ] Keyboard operable; visible focus; correct heading order.
- [ ] No `dangerouslySetInnerHTML` without a sanitiser.
- [ ] No secret or server-only value reachable from the bundle.

---

## 8. Severity taxonomy

Every comment carries one of these labels.

| Label      | Meaning                                                                                             | Effect                                                        |
| ---------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `blocker`  | Security flaw, data loss, broken core flow, standard violation                                      | Merge blocked                                                 |
| `major`    | Incorrect behaviour in an edge case, missing test for a real risk, significant maintainability harm | Merge blocked unless a tracked follow-up is agreed in writing |
| `minor`    | Should fix, low risk                                                                                | Fix now or tracked follow-up                                  |
| `nit`      | Style preference                                                                                    | Author's discretion                                           |
| `question` | Reviewer does not understand                                                                        | Must be answered                                              |
| `praise`   | Something done well                                                                                 | Encouraged — say what was good and why                        |

Rules:

- An unlabelled comment is treated as `nit`.
- **`nit` may never be used to block a merge.** Endless nitpicking is a review
  failure, not rigour.
- If you cannot articulate why something is wrong, it is a `question`, not a
  `blocker`.

---

## 9. Process

1. Author self-reviews the full diff, then requests review.
2. Reviewer reads the description, then the tests, then the implementation.
   Reading tests first reveals intent faster than reading code first.
3. Reviewer runs the change locally for anything touching auth, data, or layout.
4. Comments are left with severity labels.
5. Author addresses each comment: fixes it, or replies with a reason. Silent
   dismissal is not permitted.
6. Reviewer re-reviews **only the changes since the last review**, plus a check
   that no unrelated change slipped in.
7. Approval requires all `blocker`/`major` resolved and the checklists complete.

**Turnaround:** review within one working day. A PR waiting more than a day is a
process failure, not a code failure.

---

## 10. When to escalate

Escalate rather than argue in a comment thread when:

- the disagreement is about architecture, not implementation;
- the change contradicts the implementation plan;
- a standard in `SECURITY.md` or `TIME_SPACE_COMPLEXITY.md` is being waived;
- the reviewer and author have exchanged more than two rounds on the same point.

Escalation output is a **written decision** added to `docs/architecture.md`:
context, options, choice, consequences. Undocumented verbal decisions get
re-litigated and then reversed by accident.

---

## 11. Anti-patterns that are rejected on sight

- `catch (e) {}` and `.catch(() => {})`.
- `// TODO: add auth` or any deferred security check.
- `as any` used to make the compiler quiet.
- A test that asserts `expect(true).toBe(true)` or only checks a 200 status.
- A mock service returning fake data wired into a real page.
- Duplicated authorization logic in a second handler.
- `SELECT`-everything responses.
- A list endpoint with no pagination.
- Commented-out code.
- A 2,000-line PR described as "misc fixes".
- A "temporary" bypass, debug route, or seeded credential.
- A dependency added without justification.

---

## 12. Final rule

**Review is complete when a reviewer can explain, without reading the code again,
what the change does, how it fails, and why that failure is safe.**
