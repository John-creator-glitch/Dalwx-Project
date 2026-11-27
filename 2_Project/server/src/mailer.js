// Mail seam. Default transport = "outbox": the message is only logged, NOT delivered.
// To send real email, add a transport here (e.g. SMTP / Resend) that returns { delivered: true }.
export function createOutboxMailer(logger = console) {
  return {
    async send({ to, subject, text }) {
      logger.info?.(`[mail:outbox] to=${to} subject="${subject}" (not delivered: no real transport configured)`);
      return { delivered: false, transport: 'outbox' };
    },
  };
}
