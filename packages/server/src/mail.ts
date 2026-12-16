/** Sends sign-in codes by SMTP (SMTP_URL, e.g. smtps://user:app-password@smtp.gmail.com:465). */
import nodemailer from 'nodemailer';
import type { MailSender } from './auth.js';

export function smtpSender(url: string, from: string): MailSender {
  const transport = nodemailer.createTransport(url);
  return {
    async send(to, subject, text) {
      await transport.sendMail({ from, to, subject, text });
    },
  };
}

/** For trying things out without a mail account: prints the code in the server log. */
export const logSender: MailSender = {
  async send(to, subject) {
    console.log(`[mail to ${to}] ${subject}`);
  },
};
