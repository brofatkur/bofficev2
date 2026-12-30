import 'server-only';
import nodemailer from 'nodemailer';

export function smtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.SMTP_FROM?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !from || Boolean(user) !== Boolean(pass) || !Number.isInteger(port) || port < 1 || port > 65535) return null;

  return {
    from,
    transport: {
      host, port, secure: port === 465, requireTLS: true,
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
    },
  };
}

export async function sendSmtpEmail(config: NonNullable<ReturnType<typeof smtpConfig>>, to: string, subject: string, text: string) {
  const result = await nodemailer.createTransport(config.transport).sendMail({
    from: config.from, to, subject, text,
  });
  if (!result.accepted.length) throw new Error('Server SMTP menolak alamat tujuan.');
}
