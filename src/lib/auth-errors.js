export function getAuthErrorMessage(error) {
  const message = error?.message || '';
  const normalizedMessage = message.toLowerCase();
  if (normalizedMessage.includes('invalid login credentials')) return 'Invalid email or password.';
  if (normalizedMessage.includes('already registered') || normalizedMessage.includes('user already')) return 'An account with this email already exists.';
  if (normalizedMessage.includes('password') && (normalizedMessage.includes('short') || normalizedMessage.includes('at least') || normalizedMessage.includes('length'))) {
    return 'Password must be at least 6 characters.';
  }
  if (/invalid (?:email|email address|format)/i.test(message) || /email address.*invalid/i.test(message)) {
    return 'Enter a valid email address.';
  }
  return message || 'Authentication failed. Please try again.';
}
