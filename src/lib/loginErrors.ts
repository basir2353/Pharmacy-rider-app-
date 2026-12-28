export type LoginErrorLike = {
  message?: string;
  code?: string;
  status?: number;
};

export function isTransportFailureMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('network request failed') ||
    lower.includes('failed to connect') ||
    lower.includes('network error') ||
    lower.includes('api timeout') ||
    lower.includes('the internet connection appears to be offline')
  );
}

/** Map backend auth codes to exact rider-facing login messages. */
export function formatLoginError(error: unknown): string {
  const apiError = error as LoginErrorLike;
  const code = apiError?.code || '';
  if (code === 'USER_NOT_FOUND') {
    return 'Account not found on this server. Register on the live app, or ask an admin to approve an existing rider.';
  }
  if (code === 'INVALID_CREDENTIALS') return 'Invalid credentials.';
  if (code === 'RIDER_PENDING') return 'Application pending approval.';
  if (code === 'RIDER_REJECTED') {
    return apiError.message?.trim() || 'Application rejected.';
  }
  if (code === 'RIDER_INACTIVE') return 'Account inactive.';
  if (code === 'ROLE_DENIED') return 'This app is for approved Hera riders only.';
  if (error instanceof Error && isTransportFailureMessage(error.message)) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  const message = error instanceof Error ? error.message : '';
  if (/no account found|account not found/i.test(message)) {
    return 'Account not found on this server. Register on the live app, or ask an admin to approve an existing rider.';
  }
  if (/email or password is incorrect|invalid credentials/i.test(message)) {
    return 'Invalid credentials.';
  }
  if (/pending admin approval|application pending/i.test(message)) {
    return 'Application pending approval.';
  }
  return message || 'Sign in failed';
}
