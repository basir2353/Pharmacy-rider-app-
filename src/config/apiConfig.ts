import { API_HOST } from './apiHost';

// Android debug bundles resolve apiHost to apiHost.debug.ts through Metro.
// The default Metro configuration always resolves the production host.
export function getApiCandidates(): string[] {
  const host = API_HOST.trim();
  if (!/^https?:\/\/[^\s/]+$/.test(host)) {
    throw new Error('Invalid Rider API configuration');
  }
  return [host];
}
