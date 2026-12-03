import { Link } from "react-router";

export default function PrivacyPage() {
  return (
    <article className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">Legal</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
        Privacy policy
      </h1>
      <p className="mt-3 text-sm text-muted">
        Placeholder for the Phase One build. This document is not legal advice and must be replaced
        before a production launch.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink-soft">
        <section>
          <h2 className="text-base font-semibold text-ink">What Phase One collects</h2>
          <p className="mt-2">
            Your name, email address, a hashed password, the business details you enter, and
            security-relevant activity such as sign-ins and profile changes. Session records store
            an IP address and user-agent string so you can review active devices.
          </p>
        </section>
        <section>
          <h2 className="text-base font-semibold text-ink">What Phase One does not collect</h2>
          <p className="mt-2">
            No wallet addresses, card numbers, blockchain identifiers, or payment instructions.
            Those capabilities do not exist in this release.
          </p>
        </section>
        <section>
          <h2 className="text-base font-semibold text-ink">How data is protected</h2>
          <p className="mt-2">
            Passwords are hashed with Argon2id. Session and reset tokens are stored only as digests.
            Cookies are HttpOnly, and state-changing requests require a signed CSRF token.
            Authorisation is enforced server-side for every business record.
          </p>
        </section>
        <section>
          <h2 className="text-base font-semibold text-ink">Retention and deletion</h2>
          <p className="mt-2">
            Sessions expire automatically. Account deletion and data export are not implemented in
            Phase One; they are planned alongside the production legal review.
          </p>
        </section>
      </div>

      <p className="mt-10 text-sm text-muted">
        Questions about this placeholder?{" "}
        <Link to="/" className="font-medium text-accent hover:underline">
          Return to the homepage
        </Link>
        .
      </p>
    </article>
  );
}
