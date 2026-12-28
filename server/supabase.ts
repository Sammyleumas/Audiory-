import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase configuration.
 * Service-role key is read ONLY from process.env on the server and never exposed to browsers.
 */
const serverSupabaseUrl = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  ''
).trim();

const serverAnonKey = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

const serverServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

export function isServerSupabaseConfigured(): boolean {
  return Boolean(serverSupabaseUrl && /^https:\/\//i.test(serverSupabaseUrl) && (serverServiceRoleKey || serverAnonKey));
}

export function isServerSupabaseAdminConfigured(): boolean {
  return Boolean(serverSupabaseUrl && /^https:\/\//i.test(serverSupabaseUrl) && serverServiceRoleKey);
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedPublicClient: SupabaseClient | null = null;

/** Privileged server-only Supabase client (requires SUPABASE_SERVICE_ROLE_KEY). */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!isServerSupabaseAdminConfigured()) return null;
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(serverSupabaseUrl, serverServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAdminClient;
}

/** Token-verification server client using anon/publishable key when service role is absent. */
export function getSupabaseVerificationClient(): SupabaseClient | null {
  if (!isServerSupabaseConfigured()) return null;
  if (serverServiceRoleKey) return getSupabaseAdminClient();
  if (!cachedPublicClient) {
    cachedPublicClient = createClient(serverSupabaseUrl, serverAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedPublicClient;
}

export async function verifySupabaseBearerToken(token: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
} | null> {
  const client = getSupabaseVerificationClient();
  if (!client || !token) return null;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return {
    uid: data.user.id,
    email: data.user.email || '',
    emailVerified: Boolean(data.user.email_confirmed_at),
  };
}
