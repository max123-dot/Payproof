import { Link } from "react-router";

export default function TermsPage() {
  return (
    <article className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-xs font-semibold tracking-[0.14em] text-accent uppercase">Legal</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
        Terms of service
      </h1>
      <p className="mt-3 text-sm text-muted">
        Placeholder for the Phase One build. These terms are not a contract and must be replaced
        before a production launch.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink-soft">
        <section>
          <h2 className="text-base font-semibold text-ink">Phase One scope</h2>
          <p className="mt-2">
            This build provides account registration, authentication, business profiles, team
            visibility, and account security settings. It does not issue invoices, register wallets,
            process payments, or verify invoices publicly.
          </p>
        </section>
        <section>
          <h2 className="text-base font-semibold text-ink">Your responsibilities</h2>
          <p className="mt-2">
            Keep your password confidential, use an accurate email address, and only enter business
            information you are authorised to manage. You are responsible for activity performed
            through your account.
          </p>
        </section>
        <section>
          <h2 className="text-base font-semibold text-ink">Availability</h2>
          <p className="mt-2">
            This is a development build. Features, data, and availability may change without notice
            and no service-level commitment is made.
          </p>
        </section>
        <section>
          <h2 className="text-base font-semibold text-ink">Acceptable use</h2>
          <p className="mt-2">
            Do not attempt to access another organisation&apos;s data, disrupt the service, or use
            it for unlawful activity. Access control is enforced server-side and attempts are
            logged.
          </p>
        </section>
      </div>

      <p className="mt-10 text-sm text-muted">
        Questions about these placeholders?{" "}
        <Link to="/" className="font-medium text-accent hover:underline">
          Return to the homepage
        </Link>
        .
      </p>
    </article>
  );
}
