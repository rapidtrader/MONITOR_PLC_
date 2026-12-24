const normalizePhone = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits;
};

const normalizeEmail = (raw) => {
  const e = String(raw || '').trim().toLowerCase();
  return e || null;
};

const isValidEmail = (email) => {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

/** @returns {{ phone: string, email: string|null }} */
function parseUserContact(body, { phoneRequired = true } = {}) {
  const phone = normalizePhone(body?.phone);
  const email = normalizeEmail(body?.email);

  if (phoneRequired && phone.length < 10) {
    const err = new Error('Phone number is required (min 10 digits)');
    err.status = 400;
    throw err;
  }
  if (phone.length > 15) {
    const err = new Error('Phone number is too long');
    err.status = 400;
    throw err;
  }
  if (!isValidEmail(email)) {
    const err = new Error('Invalid email address');
    err.status = 400;
    throw err;
  }
  return { phone, email };
}

module.exports = { normalizePhone, normalizeEmail, parseUserContact };