# PAYPROOF — RESEARCH AND BROWSER GUIDELINES

**File:** RESEARCH_AND_BROWSER_GUIDELINES.md  
**Classification:** Mandatory research and implementation guideline  
**Purpose:** Ensure development decisions are informed by current documentation, real-world product research, competitor analysis and browser inspection.

---

## 1. MISSION

Do not build features based entirely on assumptions.

Before implementing a feature, investigate how established products solve similar problems, examine official documentation and identify modern implementation approaches.

Use available browser, web research, browser automation and accessibility inspection capabilities.

The purpose is to learn, validate and innovate.

PayProof must not blindly copy competitor interfaces, branding, proprietary source code or protected designs.

Study their functionality and independently implement our own solutions.

---

## 2. RESEARCH BEFORE IMPLEMENTATION

Before implementing a significant feature:

1. Understand the feature's purpose.
2. Identify the problem it solves.
3. Identify existing solutions.
4. Research established competitors.
5. Find relevant official documentation.
6. Examine modern implementation patterns.
7. Identify security implications.
8. Compare possible technical approaches.
9. Recommend an implementation.
10. Document the reasoning.

Do not perform unnecessary research for trivial changes.

Research should be proportional to the complexity and importance of the feature.

---

## 3. BROWSER RESEARCH

Use an available browser or web research skill to inspect relevant products.

Examples of products worth studying include:

- Payclave.
- Request Network.
- Request Finance.
- Coinbase Business.
- Eftsure.
- Trustpair.
- Basware.

These are research references, not products whose interfaces should be copied.

### What to investigate

For each relevant product, examine:

**User experience**

- How does onboarding work?
- How are users guided?
- How are important actions presented?
- How are errors communicated?
- How is verification displayed?

**Functional architecture**

- How does invoice creation work?
- How are business identities represented?
- How are payment destinations displayed?
- How are verification results presented?
- How are transactions tracked?

**Developer experience**

- Is there a public API?
- How is authentication handled?
- What does the API return?
- Is there documentation?
- Are webhooks available?
- What integration patterns are used?

**Security and trust**

- How are businesses verified?
- How are wallets or bank accounts verified?
- How are changes handled?
- How are customers warned about discrepancies?

Do not assume a feature exists merely because it appears in marketing material.

Verify important capabilities through official documentation or observable product behavior.

---

## 4. BROWSER FUNCTIONALITY INSPECTION

When browser automation is available, use it to inspect relevant interfaces and workflows.

Inspect:

- Navigation.
- Forms.
- Buttons.
- Modals.
- Dropdowns.
- Tables.
- Search.
- Filters.
- Loading states.
- Error states.
- Responsive behavior.

Use the browser's accessibility tree and ARIA information to inspect:

- Accessible names.
- Roles.
- Labels.
- Button descriptions.
- Form relationships.
- Keyboard accessibility.
- Focus behavior.
- Interactive element states.

Use browser developer tools when available to inspect:

- Console errors.
- Network requests.
- Failed resources.
- HTTP response codes.
- Rendering problems.
- Responsive breakpoints.

Never access restricted accounts, bypass authentication or attempt unauthorized access to competitor systems.

Do not collect private customer information.

---

## 5. ARIA AND ACCESSIBILITY INSPECTION

ARIA means Accessible Rich Internet Applications.

It helps assistive technologies understand interactive web interfaces.

When implementing PayProof, inspect the accessibility structure of our application.

Requirements:

- Use semantic HTML first.
- Use buttons for actions.
- Use links for navigation.
- Associate labels with form inputs.
- Provide accessible names.
- Maintain keyboard accessibility.
- Preserve visible focus indicators.
- Use appropriate ARIA attributes.
- Announce important dynamic status changes.
- Avoid unnecessary ARIA roles.
- Do not create misleading accessibility labels.

Use automated accessibility testing tools where available, such as axe-core.

Do not assume that a visually correct interface is automatically accessible.

---

## 6. COMPETITOR ANALYSIS

For every major product feature, investigate whether competitors already offer similar functionality.

Create a comparison containing:

| Category    | Research question                               |
| ----------- | ----------------------------------------------- |
| Product     | What problem does it solve?                     |
| Users       | Who is its target audience?                     |
| Workflow    | How does the feature work?                      |
| Technology  | What documented technical approach does it use? |
| Security    | What trust mechanisms does it provide?          |
| API         | Can other applications integrate it?            |
| Limitations | What gaps can be independently identified?      |
| Opportunity | How could PayProof improve the experience?      |

Distinguish documented facts from your own observations and hypotheses.

Do not fabricate competitor weaknesses.

Do not make unsupported claims that PayProof is better than a competitor.

---

## 7. DESIGN RESEARCH

When developing a new page or component:

- Inspect relevant modern fintech products.
- Study information hierarchy.
- Examine spacing and typography.
- Understand how they display financial information.
- Study status indicators.
- Examine responsive layouts.
- Identify useful interaction patterns.

Create an original PayProof design system.

Do not reproduce proprietary logos, illustrations, brand assets or complete interfaces.

Use inspiration to improve usability, not to create a clone.

---

## 8. OFFICIAL DOCUMENTATION FIRST

Technical decisions should prioritize official documentation.

Examples:

**React**
https://react.dev/

**Vite**
https://vite.dev/

**TypeScript**
https://www.typescriptlang.org/docs/

**Express**
https://expressjs.com/

**Prisma**
https://www.prisma.io/docs

**PostgreSQL**
https://www.postgresql.org/docs/

**QDay**
https://wiki.qday.info/

**Viem**
https://viem.sh/

**Wagmi**
https://wagmi.sh/

**OWASP**
https://owasp.org/

**OpenZeppelin**
https://docs.openzeppelin.com/

Use current documentation rather than outdated tutorials.

Verify that examples match the installed version of the package.

Do not blindly paste code from tutorials.

---

## 9. TECHNICAL DECISION MAKING

When multiple implementation approaches exist:

1. Identify the alternatives.
2. Compare their benefits.
3. Compare their limitations.
4. Assess security.
5. Assess performance.
6. Assess maintenance requirements.
7. Assess compatibility with PayProof.
8. Recommend the simplest suitable solution.

Avoid unnecessary dependencies and complex infrastructure.

Do not introduce a new technology without explaining why it is needed.

---

## 10. RESEARCH DOCUMENTATION

For significant research, record findings in the appropriate project documentation.

Include:

- Research date.
- Feature being investigated.
- Products examined.
- Official documentation reviewed.
- Relevant observations.
- Technical options.
- Security considerations.
- Performance considerations.
- Final recommendation.
- Sources.

Use source links so future developers can verify the findings.

Do not present outdated information as current.

---

## 11. BROWSER TESTING OF PAYPROOF

After implementing frontend functionality, inspect our own application in a real browser.

Test:

- Registration.
- Login.
- Logout.
- Business creation.
- Dashboard navigation.
- Form validation.
- Error handling.
- Responsive layouts.
- Keyboard interaction.
- Accessible names.
- Network failures.

Verify that the interface reflects actual backend state.

Use browser automation for repeatable workflows where appropriate.

Do not rely only on screenshots.

---

## 12. RESEARCH AND IMPLEMENTATION RULES

- Never fabricate browser observations.
- Never claim to have inspected a website without actually accessing it.
- Never assume undocumented competitor functionality.
- Never copy proprietary source code.
- Never expose personal information encountered during research.
- Never use outdated technical instructions without checking compatibility.
- Never make technical decisions solely because a competitor uses a particular technology.
- Never prioritize visual imitation over product usability.
- Always distinguish verified facts from hypotheses.

---

## 13. AI CODING AGENT INSTRUCTION

Act as a product researcher, senior engineer and technical investigator.

Before implementing significant features, research how the problem is addressed in the current market.

Use browser tools and official documentation where available.

Inspect interfaces, workflows, accessibility structure and developer documentation.

Identify opportunities to improve on existing solutions.

Then independently design and implement the PayProof version.

The goal is to build an original product informed by real-world research.

**Do not blindly imitate. Investigate, understand, evaluate and innovate.**

**END OF RESEARCH AND BROWSER GUIDELINES**

# RESEARCH_AND_BROWSER_GUIDELINES.md

**Project:** PayProof — Smart Invoice Verification
**Status:** Mandatory engineering standard.

Two disciplines are defined here: how we establish facts before writing code
(§1–§4), and how we verify the application in a real browser before calling a
stage complete (§5–§9).

Both exist to prevent the same failure: **a confident claim that was never
checked.** An unverified version number, an unread API, or a page nobody opened
at 375px wide are all the same defect class — assertion without evidence.

---

## PART A — RESEARCH

## 1. Source hierarchy

Use the highest available source. Never substitute a lower tier when a higher one
exists.

| Tier | Source                                                               | Use                                            |
| ---- | -------------------------------------------------------------------- | ---------------------------------------------- |
| 1    | Official documentation for the exact version in use                  | API, behaviour, configuration                  |
| 2    | Official changelog / release notes / migration guide                 | Breaking changes, deprecations                 |
| 3    | Official source code or type definitions in `node_modules`           | Ambiguity in tier 1–2                          |
| 4    | Maintained community discussion (GitHub issue with maintainer reply) | Known bugs, workarounds                        |
| 5    | Blog posts, tutorials, Stack Overflow                                | **Leads only** — must be confirmed by tier 1–3 |
| 6    | Model memory / recall                                                | **Never** sufficient on its own                |

Rules:

- Training data has a cutoff and is frequently wrong about versions. Treat it as
  a hypothesis, not a fact.
- Never cite a blog post as justification for a security or data-handling
  decision. Confirm against tier 1.
- If tiers conflict, the higher tier wins, and the conflict is noted in the PR.
- If a fact cannot be confirmed at tier 1–3, write "unverified" in the notes and
  design defensively. Do not present it as established.

---

## 2. Version verification before installing

Before adding or upgrading any dependency, record the following in the PR or the
stage notes:

1. **Latest stable version** and its release date (from the registry).
2. **Node engine range** — does it support the runtime in use?
3. **Peer dependency constraints** — does it conflict with what is installed?
4. **Maintenance status** — last publish, open critical advisories, whether a
   successor package exists.
5. **License** — compatible with the project.
6. **Bundle cost** (frontend only) — measured or from the package's published
   size, checked against the budget in `TIME_SPACE_COMPLEXITY.md`.
7. **Install scripts** — does it run `postinstall`? What does it do?

### Procedure

```bash
# What is actually published, newest first
npm view <pkg> versions --json | tail -20
npm view <pkg> version dist-tags time.modified engines peerDependencies license

# What the registry says about advisories
npm audit --json

# What actually got installed (authoritative — after install)
node -e "console.log(require('<pkg>/package.json').version)"
```

The **installed** version from `node_modules` is the only version that matters
when reading docs. Read the documentation for that version, not for `latest`.

### The "compatible, maintained stable release" rule

The implementation plan requires compatible, maintained stable releases. That
means:

- ✅ Latest stable within the current major, if peers resolve cleanly.
- ⚠️ A newer major only with a documented reason and a read of its migration
  guide.
- ❌ A release candidate, alpha, beta, or `next` tag in production paths.
- ❌ A package unmaintained for over 12 months when a maintained alternative
  exists and the package sits on an auth, crypto, or data path.
- ❌ "It's popular" as justification. Popularity is not a compatibility
  argument.

If a version string looks wrong — an implausible major, a `0.0.0`, a version that
does not exist upstream — **stop and verify**. A corrupted or shimmed package
manager can install something other than what you asked for. Confirm with the
authoritative command above before proceeding.

---

## 3. Reading documentation correctly

1. **Check the version selector** on the docs site. Confirm it matches the
   installed version. Most "the docs are wrong" reports are version mismatches.
2. **Read the section you need, not the tutorial.** Tutorials omit the constraints
   that matter (transactions, error modes, cleanup).
3. **Prefer the type definitions.** When prose is ambiguous, `node_modules/<pkg>`
   `.d.ts` files are the contract. They cannot be out of date relative to what
   runs.
4. **Read the migration guide before a major upgrade**, in full. Skim-reading a
   breaking-changes list is how silent behaviour changes ship.
5. **Check the security section** of any package touching auth, sessions,
   cookies, hashing, or database access.
6. **Verify a claim by executing it.** A five-line script beats an hour of
   inference. Especially for: cookie behaviour, transaction semantics, error
   shapes, and date/time handling.

### Time-boxing

Research is time-boxed to what the decision requires:

- Small API question: minutes, tier 1 only.
- New dependency: up to 30 minutes, all of §2.
- Framework upgrade: as long as needed, plus a written migration plan.
- If research exceeds the box without an answer: **stop, write down what is
  unknown, and raise it.** Guessing past a time box converts a small unknown into
  a large defect.

---

## 4. Recording research

Every stage that involves a version, an API contract, or an architectural choice
records its findings in `docs/architecture.md` (or the stage notes):

```markdown
### Decision: <short title>

- Date / stage
- Question: what was unknown
- Sources: exact URLs, tiers
- Finding: what is true, with the version it applies to
- Decision: what we did
- Consequences / risks: what this commits us to
- Unverified: anything still open
```

The `Unverified` line is not optional. It is the honest boundary of what we know,
and it is what the next engineer reads first.

---

## PART B — BROWSER VERIFICATION

## 5. The rule

**A stage is not complete until its UI has been opened in a real browser, at
three widths, with the console open.** Type checks and unit tests do not verify
layout, focus order, contrast, or real network behaviour.

"Looks fine" is not a result. A verification result is a recorded observation.

---

## 6. Required viewports

| Name    | Size       | Represents                         |
| ------- | ---------- | ---------------------------------- |
| Mobile  | 375 × 812  | iPhone-class, the constrained case |
| Tablet  | 768 × 1024 | Breakpoint stress                  |
| Desktop | 1440 × 900 | Primary design target              |

Also check one extreme: **320px** width (no horizontal scroll, no clipped text)
and one **zoomed 200%** desktop view (WCAG reflow — content must not require
horizontal scrolling).

---

## 7. Verification procedure per page

For every page and every state:

1. **Open with DevTools open.** Console and Network tabs visible for the whole
   pass.
2. **Console must be clean** — zero errors, zero warnings. A React key warning or
   a failed favicon request is a finding, not noise.
3. **Network** — no 4xx/5xx except the ones the page is _testing_; no duplicated
   requests; no request larger than the budget; no secret in a URL or response
   visible to the client.
4. **States** — verify all of: default, loading, empty, error, and disabled.
   Force each one (throttle, offline, clear the data). A page verified only in
   its happy state is unverified.
5. **Interaction** — every button, link, and form submits something. No dead
   controls. No control that does nothing without a disabled state explaining why.
6. **Layout** — no horizontal scrollbar at any width; no overlapping text; no
   truncated labels; no element that shifts as data loads (CLS).
7. **Keyboard** — `Tab` through the entire page: focus is visible at every stop,
   order is logical, nothing is unreachable, no focus trap outside modals, and
   `Escape` closes overlays.
8. **Forms** — submit empty, submit invalid, submit valid. Errors appear next to
   the field, are announced to assistive tech, are not colour-only, and the field
   retains its value.
9. **Zoom / long content** — a very long business name, a very long email, and
   200% zoom must not break the layout.
10. **Slow network** — throttle to Slow 3G: loading states must appear, and the
    page must remain usable.

Record the outcome as a line per page:

```
✅ /login — 375/768/1440 — console clean, empty+error states verified, keyboard OK
❌ /dashboard — 375 — business name overflows card, horizontal scroll at 320px
```

---

## 8. Accessibility checks (per page, before sign-off)

- Every input has an associated `<label>` (or `aria-label`); placeholder is not a
  label.
- Every image has meaningful `alt`, or `alt=""` if decorative.
- Heading order is sequential (one `h1`, no skipped levels).
- Colour contrast ≥ 4.5:1 for body text, ≥ 3:1 for large text and UI boundaries.
- Interactive targets ≥ 24×24 CSS px (WCAG 2.2 minimum), 44×44 preferred.
- Focus is never removed without a visible replacement.
- Status messages (success, error, save confirmation) are exposed via a live
  region, not colour alone.
- Run an automated pass (axe DevTools or Lighthouse accessibility) and record the
  score. Automated checks catch roughly a third of issues — the manual checks
  above are the rest.

---

## 9. Verification evidence

Sign-off for a stage requires:

- [ ] Screenshots at 375, 768, 1440 for each new/changed page.
- [ ] Console output captured (empty, or findings listed).
- [ ] Lighthouse run recorded: Performance, Accessibility, Best Practices, SEO
      with the four key metrics, on the production build (`vite build` +
      `vite preview`), **not** the dev server.
- [ ] Network tab checked for leaked secrets and unexpected requests.
- [ ] Each state (loading / empty / error / disabled) observed, not assumed.
- [ ] Keyboard-only pass completed.
- [ ] Every finding either fixed or filed with a severity and an owner.

Lighthouse on a dev server is meaningless — HMR, unminified code and source maps
distort every metric. Always measure the built output.

---

## 10. What is not verification

The following are **not** evidence that a page works:

- "The component renders in a test." Tests do not exercise real CSS, real fonts,
  real viewport constraints, or real network failure.
- "The build succeeded." A successful build is a precondition, not a result.
- "It worked when I wrote it." Not reproducible, therefore not evidence.
- "The design looks right in the mock." The mock is not the implementation.
- A screenshot at 1440px only. The constrained case is where layouts break.
- TypeScript compiling. Types do not check runtime data, null responses, or error
  paths.

---

## 11. Final rule

**Research before you build, and open the page before you claim it works.**

If a claim cannot be backed by a source, a command, or a recorded browser
observation, it is not a claim — it is a guess, and it must be labelled as one.
