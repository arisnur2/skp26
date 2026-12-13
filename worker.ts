import { onRequest } from './functions/api/[[path]].ts';

interface AssetsFetcher {
  fetch(input: Request | string): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetsFetcher;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  SESSION_SECRET?: string;
  PKP_ADMIN_USER_ID?: string;
  PKP_ADMIN_PASSWORD?: string;
  PKP_STAFF_USER_ID?: string;
  PKP_STAFF_PASSWORD?: string;
  FIREBASE_PROJECT_ID?: string;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
