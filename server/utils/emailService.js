const nodemailer = require('nodemailer');
const { adminEmails } = require('./authConfig');

const smtp = () => ({
  host: String(process.env.SMTP_HOST || '').trim(),
  port: Number(process.env.SMTP_PORT) || 587,
  user: String(process.env.SMTP_USER || '').trim(),
  pass: String(process.env.SMTP_PASS || '').trim()
});

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;
  const { host, port, user, pass } = smtp();
  if (!host || !user || !pass) return null;
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
  return transporter;
};

// Whether emails can go out, and from which address (shown in Admin → Settings). No secrets.
const emailStatus = () => ({
  configured: Boolean(getTransporter()),
  from: getTransporter() ? smtp().user : ''
});

// Sends an email and throws if it can't (Admin → Settings → Send a Test Email shows why).
// Replies go to `replyTo`; otherwise to the admin address when emails are sent from another
// account, so a customer who answers an email reaches the team. `bcc` sends the team a
// hidden copy; `attachments` are nodemailer attachments (the invoice PDF).
const deliverEmail = async (to, subject, html, { replyTo, bcc = [], attachments = [] } = {}) => {
  const mailer = getTransporter();
  if (!mailer) throw new Error('Emails are not set up: SMTP_HOST, SMTP_USER and SMTP_PASS are needed on the server.');
  const from = smtp().user;
  const reply = replyTo || adminEmails().find((email) => email !== from.toLowerCase());
  const recipients = new Set(String(to).toLowerCase().split(',').map((email) => email.trim()));
  const copies = [...new Set(bcc.map((email) => String(email).trim().toLowerCase()))].filter((email) => email && !recipients.has(email));
  return mailer.sendMail({
    from: `"${String(process.env.EMAIL_FROM_NAME || 'Travollet').replace(/["\r\n]/g, '')}" <${from}>`,
    to,
    subject,
    html,
    ...(reply ? { replyTo: reply } : {}),
    ...(copies.length ? { bcc: copies } : {}),
    ...(attachments.length ? { attachments } : {})
  });
};

// Sends an email. Never throws: a failed email must not break a booking or a login.
const sendEmail = async (to, subject, html, options) => {
  try {
    return await deliverEmail(to, subject, html, options);
  } catch (error) {
    console.error('[EMAIL] Not sent:', subject, '-', error.message);
    return null;
  }
};

module.exports = { sendEmail, deliverEmail, emailStatus };
