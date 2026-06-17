// Gmail SMTP via Nodemailer. Requires a Gmail "App Password" (16 chars),
// not the account's normal password — see .env.example for setup steps.

import nodemailer from "nodemailer";

let cachedTransporter = null;

export function isMailerConfigured() {
  const user = process.env.GMAIL_USER || "";
  const pass = process.env.GMAIL_APP_PASSWORD || "";
  return Boolean(user) && Boolean(pass) && !pass.includes("your_");
}

function getTransporter() {
  if (!isMailerConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
  return cachedTransporter;
}

export async function sendRecapEmail({ to, subject, html }) {
  const transporter = getTransporter();
  if (!transporter) {
    throw new Error(
      "Email isn't configured yet. Set GMAIL_USER and GMAIL_APP_PASSWORD in .env " +
        "(GMAIL_APP_PASSWORD must be a Gmail App Password, not your normal password)."
    );
  }
  await transporter.sendMail({
    from: `"English Speaking Coach" <${process.env.GMAIL_USER}>`,
    to,
    subject,
    html,
  });
}
