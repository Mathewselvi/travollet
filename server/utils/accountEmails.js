const { sendEmail } = require('./emailService');
const { getSettings } = require('./settings');
const { adminEmails } = require('./authConfig');
const { escapeHtml, emailLayout, whatsappLink, formatDate } = require('./emailTemplates');

const button = (href, label) => `<p style="margin:24px 0"><a href="${escapeHtml(href)}"
  style="background:#000;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${escapeHtml(label)}</a></p>
  <p style="font-size:13px;color:#555">If the button doesn't work, copy this link into your browser:<br>${escapeHtml(href)}</p>`;

const send = async (to, subject, title, body) => {
  const settings = await getSettings();
  return sendEmail(to, subject, emailLayout({ title, body, settings }));
};

const sendVerificationEmail = (user, link) => send(user.email, 'Confirm your email address', 'Confirm your email address', `
  <p>Hi ${escapeHtml(user.name)}, welcome! Please confirm this is your email address.</p>
  ${button(link, 'Confirm my email')}
  <p style="font-size:13px;color:#555">The link works for 2 days. If you didn't create an account, you can ignore this email.</p>`);

const sendPasswordResetEmail = (user, link) => send(user.email, 'Reset your password', 'Reset your password', `
  <p>Hi ${escapeHtml(user.name)}, we received a request to reset your password.</p>
  ${button(link, 'Choose a new password')}
  <p style="font-size:13px;color:#555">The link works for 30 minutes and can be used once. If you didn't ask for this, ignore this email: your password stays the same.</p>`);

const sendPasswordChangedEmail = (user) => send(user.email, 'Your password was changed', 'Your password was changed', `
  <p>Hi ${escapeHtml(user.name)}, the password for your account was just changed and you were signed out on other devices.</p>
  <p>If this wasn't you, reset your password straight away from the login page and contact us.</p>`);

// New chat message from a customer (sent at most once per conversation burst).
const sendNewMessageAlert = async (customer, content) => {
  const team = adminEmails();
  if (!team.length) return;
  const wa = whatsappLink(customer.phone);
  await sendEmail(team.join(', '), `New message from ${customer.name}`, emailLayout({
    title: `New message from ${customer.name}`,
    body: `<p style="white-space:pre-wrap">${escapeHtml(content)}</p>
      <p><strong>Email:</strong> ${escapeHtml(customer.email)}<br><strong>Phone:</strong> ${escapeHtml(customer.phone || 'Not given')}${wa ? ` · <a href="${wa}">WhatsApp</a>` : ''}</p>
      <p>Reply in Admin → Messages.</p>`,
    settings: await getSettings()
  }), { replyTo: customer.email });
};

const sendEnquiryAlert = async (enquiry) => {
  const team = adminEmails();
  if (!team.length) return;
  const wa = whatsappLink(enquiry.phone, `Hi ${enquiry.name}, thanks for your enquiry.`);
  await sendEmail(team.join(', '), `New enquiry from ${enquiry.name}`, emailLayout({
    title: `New enquiry from ${enquiry.name}`,
    body: `<p style="white-space:pre-wrap">${escapeHtml(enquiry.message)}</p>
      <p><strong>Phone:</strong> ${escapeHtml(enquiry.phone)}${wa ? ` · <a href="${wa}">WhatsApp</a>` : ''}<br>
      <strong>Email:</strong> ${escapeHtml(enquiry.email || 'Not given')}<br>
      ${enquiry.travelDate ? `<strong>Travel date:</strong> ${formatDate(enquiry.travelDate)}<br>` : ''}
      ${enquiry.guests ? `<strong>Travellers:</strong> ${enquiry.guests}` : ''}</p>
      <p>See all enquiries in Admin → Enquiries.</p>`,
    settings: await getSettings()
  }), { replyTo: enquiry.email || undefined });
};

module.exports = {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
  sendNewMessageAlert,
  sendEnquiryAlert
};
