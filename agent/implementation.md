# PAYPROOF — PHASE ONE IMPLEMENTATION PLAN

**Project:** PayProof — Smart Invoice Verification  
**Phase:** 01 — Foundation & Business Management  
**Status:** Ready for implementation  
**Architecture:** React + TypeScript + Node.js + PostgreSQL  
**Target ecosystem:** QDay (future blockchain integration)

---

## 1. MISSION

Build the complete foundational version of PayProof, including its frontend, backend, database, authentication system and business management functionality.

Phase One must deliver a functional application, not merely a visual prototype.

The application must have a professional fintech interface, a properly structured backend, persistent database storage, secure authentication and a modular architecture that supports subsequent development.

### Product vision

PayProof combines business invoicing with payment trust and verification infrastructure.

Its primary purpose is to establish trusted relationships between:

- Businesses.
- Business administrators.
- Authorized wallet addresses.
- Invoices.
- Customers.
- External applications using the PayProof API.

### Phase One objective

Establish the foundation upon which wallet verification, cryptographically signed invoices, QDay payments and the public verification API will be developed.

---

## 2. NON-NEGOTIABLE DEVELOPMENT DIRECTIVES

Before writing any code:

1. Read and follow `SECURITY.md`.
2. Read and follow `TIME_SPACE_COMPLEXITY.md`.
3. Read and follow `CODE_REVIEW.md`.
4. Read and follow `RESEARCH_AND_BROWSER_GUIDELINES.md`.
5. Inspect the existing repository before modifying anything.
6. Research current official documentation for the selected technologies.
7. Check package compatibility and maintenance status before installing dependencies.
8. Produce an implementation checklist before beginning development.

These documents are mandatory engineering standards.

Do not bypass them for convenience.

### General rules

- Use TypeScript throughout the frontend and backend.
- Avoid unnecessary dependencies.
- Use modular, reusable components.
- Follow separation of concerns.
- Never hardcode secrets.
- Never use mock functionality to represent completed production functionality.
- Never silently ignore errors.
- Never leave unfinished functionality presented as operational.
- Do not modify unrelated files without justification.
- Do not introduce blockchain functionality prematurely.

---

## 3. TECHNOLOGY STACK

### Frontend

- React
- Vite
- TypeScript
- Tailwind CSS
- React Router
- TanStack Query where server-state management is useful.
- React Hook Form for form management.
- Zod for validation.

### Backend

- Node.js
- TypeScript
- Express
- Zod
- Prisma ORM
- PostgreSQL

### Development and quality assurance

- Vitest
- React Testing Library
- Supertest
- ESLint
- Prettier
- TypeScript strict mode

Use compatible, maintained stable releases at implementation time. Verify versions before installation.

Do not introduce a package merely because it is popular.

---

## 4. APPLICATION ARCHITECTURE

Use a modular monorepo structure.

```text
payproof/
│
├── client/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── ui/
│   │   │   ├── navigation/
│   │   │   ├── dashboard/
│   │   │   └── forms/
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── businesses/
│   │   │   └── dashboard/
│   │   ├── layouts/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── lib/
│   │   ├── routes/
│   │   ├── types/
│   │   └── main.tsx
│   └── package.json
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── database/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   └── businesses/
│   │   ├── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   └── package.json
│
├── prisma/
│   └── schema.prisma
│
├── docs/
│   ├── architecture.md
│   └── api-specification.md
│
├── .env.example
├── .gitignore
├── package.json
├── PHASE_ONE_IMPLEMENTATION_PLAN.md
├── SECURITY.md
├── TIME_SPACE_COMPLEXITY.md
├── CODE_REVIEW.md
└── RESEARCH_AND_BROWSER_GUIDELINES.md
```

Adapt this structure only when there is a documented technical reason.

---

## 5. FRONTEND REQUIREMENTS

### 5.1 Design direction

Create a premium, modern fintech SaaS experience.

The interface should communicate:

- Trust.
- Security.
- Professionalism.
- Financial clarity.
- Simplicity.

Avoid generic dashboard templates and unnecessary visual decoration.

Design must be consistent across all pages.

### 5.2 Design system

Establish reusable:

- Colors.
- Typography.
- Spacing.
- Border radii.
- Shadows.
- Buttons.
- Form fields.
- Cards.
- Tables.
- Status indicators.
- Modals.
- Notifications.
- Loading states.
- Empty states.
- Error states.

Use a restrained professional palette, with dark navy, neutral surfaces and a clear blue accent as an initial direction.

Do not introduce excessive gradients or decorative animations.

### 5.3 Required pages

**Public pages**

- Landing page.
- Login page.
- Registration page.
- Forgot-password page.
- Privacy policy placeholder clearly identified as pending.
- Terms placeholder clearly identified as pending.

**Authenticated application**

- Dashboard.
- Business profile.
- Business settings.
- Team/member management interface (where implemented).
- Account settings.
- Security settings.

### 5.4 Dashboard

The dashboard should include:

- Welcome section.
- Business verification status.
- Business profile completion.
- Registered wallet count (initially zero).
- Total invoices (initially zero).
- Recent activity.
- Quick actions.
- Account/security notifications.

All displayed information must originate from the backend.

Do not fabricate financial figures or verification statuses.

### 5.5 Business profile management

Users must be able to:

- Create a business profile.
- View their business profile.
- Update permitted business details.
- View verification status.
- View business registration date.
- View authorized members.
- View registered domains when that module becomes available.

Use clearly defined verification states:

- NOT_STARTED
- PENDING
- VERIFIED
- REJECTED
- REQUIRES_REVIEW

Do not mark businesses as VERIFIED simply because they registered.

### 5.6 Frontend engineering rules

- Use reusable components.
- Keep components focused.
- Separate API requests from presentation.
- Validate forms on the client and server.
- Handle API errors gracefully.
- Provide loading and disabled states.
- Make the application responsive.
- Support keyboard navigation.
- Provide accessible form labels.
- Do not expose sensitive backend information.
- Avoid unnecessary global state.

---

## 6. BACKEND REQUIREMENTS

Build a modular REST API.

### Initial modules

**Authentication**

- Registration.
- Login.
- Logout.
- Current-user endpoint.
- Session management.
- Password reset foundation.

**Users**

- Retrieve authenticated user.
- Update permitted profile information.

**Businesses**

- Create business.
- Retrieve business.
- Update permitted business information.
- Retrieve businesses belonging to the authenticated user.

### Proposed endpoints

```text
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/logout
GET    /api/v1/auth/me

GET    /api/v1/users/me
PATCH  /api/v1/users/me

POST   /api/v1/businesses
GET    /api/v1/businesses
GET    /api/v1/businesses/:id
PATCH  /api/v1/businesses/:id

GET    /api/v1/health
```

These endpoints must enforce authentication and authorization where applicable.

### Backend standards

- Centralized error handling.
- Request validation.
- Consistent API response structure.
- Structured logging.
- Database transaction support.
- Pagination for collection endpoints.
- Explicit authorization checks.
- Secure environment configuration.
- API versioning.

---

## 7. DATABASE REQUIREMENTS

Use PostgreSQL with Prisma.

### Initial models

**User**

- id
- email
- passwordHash
- fullName
- createdAt
- updatedAt

**Business**

- id
- name
- slug
- description
- website
- contactEmail
- verificationStatus
- createdAt
- updatedAt

**BusinessMember**

- id
- userId
- businessId
- role
- createdAt

### Database rules

- Use appropriate foreign keys.
- Enforce unique constraints.
- Index frequently queried columns.
- Use appropriate data types.
- Avoid storing redundant information.
- Use migrations.
- Preserve referential integrity.
- Apply authorization at the application layer.
- Never trust client-supplied ownership identifiers.

Business creation must associate the authenticated creator with the business using an appropriate database transaction.

A business must never be accessible merely because someone knows its ID.

---

## 8. AUTHENTICATION AND AUTHORIZATION

Implement secure authentication.

Requirements:

- Password hashing using a maintained password-hashing algorithm such as Argon2id.
- Secure session management.
- HTTP-only cookies where cookie-based authentication is used.
- Appropriate SameSite and Secure cookie settings.
- CSRF protection where applicable.
- Login rate limiting.
- Account enumeration protection.
- Server-side authorization.
- Secure logout and session invalidation.

Use role-based access control.

Initial roles:

- OWNER
- ADMIN
- MEMBER

Only authorized members may access business resources.

Do not store access tokens or secrets in localStorage.

---

## 9. TESTING REQUIREMENTS

Every module must include appropriate tests.

### Frontend

- Component rendering.
- Form validation.
- Navigation.
- Loading states.
- Error states.
- Authentication flow.

### Backend

- Endpoint validation.
- Authentication.
- Authorization.
- Database operations.
- Invalid input.
- Duplicate registration.
- Unauthorized business access.

### Integration

- User registration.
- Login.
- Business creation.
- Business retrieval.
- Business ownership enforcement.

Do not consider a module complete merely because it compiles.

---

## 10. IMPLEMENTATION SEQUENCE

Follow this order.

**Stage 1 — Repository inspection and setup**

- Inspect the repository.
- Verify runtime and package manager.
- Establish workspace.
- Configure TypeScript.
- Configure linting and formatting.

**Stage 2 — Database foundation**

- Configure PostgreSQL.
- Configure Prisma.
- Create initial models.
- Run migrations.
- Verify database connectivity.

**Stage 3 — Backend foundation**

- Configure Express.
- Configure environment validation.
- Add centralized errors.
- Add request validation.
- Add logging.
- Implement health endpoint.

**Stage 4 — Authentication**

- Implement registration.
- Implement login.
- Implement logout.
- Implement session handling.
- Implement current-user endpoint.
- Test authentication security.

**Stage 5 — Business management**

- Implement business models.
- Implement business endpoints.
- Implement membership and ownership rules.
- Test authorization.

**Stage 6 — Frontend foundation**

- Establish design system.
- Implement public layouts.
- Implement authentication pages.
- Implement dashboard layout.
- Implement reusable components.

**Stage 7 — Frontend integration**

- Connect authentication.
- Connect business management.
- Connect dashboard data.
- Add loading, error and empty states.

**Stage 8 — Quality assurance**

- Run tests.
- Run linting.
- Run type checks.
- Run dependency checks.
- Perform security review.
- Test responsive layouts.
- Fix all release-blocking issues.

---

## 11. ACCEPTANCE CRITERIA

Phase One is complete only when:

1. A user can register successfully.
2. A user can log in and log out.
3. Authentication persists according to the chosen session strategy.
4. A user can create a business.
5. Business information persists in PostgreSQL.
6. Users cannot access unauthorized business records.
7. The dashboard displays actual backend data.
8. Forms have appropriate validation.
9. Errors are handled consistently.
10. The application works on mobile and desktop.
11. TypeScript strict checks pass.
12. Automated tests pass.
13. Security checks are completed.
14. No known critical or high-severity vulnerabilities remain unresolved.
15. The application can be started using documented instructions.

---

## 12. PHASE ONE EXCLUSIONS

Do not implement these prematurely:

- QDay payment execution.
- tUSD8 settlement.
- Smart contract deployment.
- Production wallet verification.
- Cryptographically signed invoices.
- Public verification API.
- API billing.
- Multi-chain support.
- AI fraud scoring.

Prepare clean architectural extension points for these features without pretending they already exist.

---

## 13. FINAL EXECUTION INSTRUCTION

Act as a senior full-stack engineer responsible for delivering a maintainable financial technology application.

Work incrementally.

Before each stage:

- Explain the objective.
- Identify dependencies.
- Identify risks.
- Define acceptance criteria.

After each stage:

- Run relevant checks.
- Review the changes.
- Document completed work.
- Report outstanding issues.

Do not skip stages or silently make major architectural decisions.

The final deliverable must be a working, tested Phase One application, not merely a collection of attractive screens.

**END OF PHASE ONE IMPLEMENTATION PLAN**
