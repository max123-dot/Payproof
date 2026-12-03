import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { logger } from "./logger.js";

export interface PasswordResetEmail {
  to: string;
  fullName: string;
  resetUrl: string;
  expiresMinutes: number;
}

export interface AccountExistsEmail {
  to: string;
  fullName: string;
}

export interface Mailer {
  sendPasswordReset(input: PasswordResetEmail): Promise<void>;
  sendAccountExistsNotice(input: AccountExistsEmail): Promise<void>;
}

/**
 * Development mailer: writes RFC-822 `.eml` files into `.local/mail-outbox`
 * (gitignored) instead of logging. Tokens never reach the log stream, and the
 * outbox is inspectable with any mail client (SECURITY.md §6.4).
 */
const OUTBOX_DIR = path.resolve(import.meta.dirname, "../../../.local/mail-outbox");

function resetBody(input: PasswordResetEmail): string {
  return [
    `Hello ${input.fullName},`,
    "",
    "Use the link below to reset your PayProof password.",
    `The link expires in ${input.expiresMinutes} minutes and can be used once.`,
    "",
    input.resetUrl,
    "",
    "If you did not request a password reset, you can ignore this email.",
    "",
    "— PayProof",
  ].join("\n");
}

function accountExistsBody(input: AccountExistsEmail): string {
  return [
    `Hello ${input.fullName},`,
    "",
    "Someone tried to create a PayProof account with this email address.",
    "If that was you, sign in instead or use the password reset flow.",
    "If it was not you, no action is required.",
    "",
    "— PayProof",
  ].join("\n");
}

function renderMessage(to: string, subject: string, text: string): string {
  const from = env.MAIL_FROM ?? "PayProof <no-reply@payproof.local>";
  return [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@payproof.local>`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    text,
    "",
  ].join("\r\n");
}

class DevelopmentMailer implements Mailer {
  async sendPasswordReset(input: PasswordResetEmail): Promise<void> {
    await this.write(input.to, "Reset your PayProof password", resetBody(input));
  }

  async sendAccountExistsNotice(input: AccountExistsEmail): Promise<void> {
    await this.write(
      input.to,
      "A PayProof account already exists for this email",
      accountExistsBody(input),
    );
  }

  private async write(to: string, subject: string, text: string): Promise<void> {
    await mkdir(OUTBOX_DIR, { recursive: true });
    const file = path.join(OUTBOX_DIR, `${Date.now()}-${randomUUID()}.eml`);
    await writeFile(file, renderMessage(to, subject, text), "utf8");
    logger.info({ outboxFile: file }, "Development email written to local outbox");
  }
}

class SmtpMailer implements Mailer {
  private readonly transporter: Transporter;

  constructor(
    private readonly from: string,
    url: string,
  ) {
    this.transporter = nodemailer.createTransport({
      url,
      // Every outbound network call is bounded (TIME_SPACE_COMPLEXITY.md §6).
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  async sendPasswordReset(input: PasswordResetEmail): Promise<void> {
    await this.send(input.to, "Reset your PayProof password", resetBody(input));
  }

  async sendAccountExistsNotice(input: AccountExistsEmail): Promise<void> {
    await this.send(
      input.to,
      "A PayProof account already exists for this email",
      accountExistsBody(input),
    );
  }

  private async send(to: string, subject: string, text: string): Promise<void> {
    await this.transporter.sendMail({ from: this.from, to, subject, text });
  }
}

export function createMailer(): Mailer {
  if (env.NODE_ENV === "production") {
    if (!env.SMTP_URL || !env.MAIL_FROM) {
      throw new Error("SMTP_URL and MAIL_FROM are required in production");
    }
    return new SmtpMailer(env.MAIL_FROM, env.SMTP_URL);
  }
  return new DevelopmentMailer();
}

export const mailer = createMailer();
