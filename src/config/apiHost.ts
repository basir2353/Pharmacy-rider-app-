export const API_HOST = 'https://hera-api-production-fd853786.up.railway.app';

if (!/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/.test(API_HOST)) {
  throw new Error('Invalid production Rider API configuration');
}
