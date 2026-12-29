export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  if (!email || email.length > 254 || /\s/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every(label =>
    label.length > 0 && label.length <= 63 &&
    !label.startsWith('-') && !label.endsWith('-') &&
    /^[\p{L}\p{N}-]+$/u.test(label)
  );
}
