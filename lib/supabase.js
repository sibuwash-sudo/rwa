import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anon && !url.includes("your-project"));

let _client = null;
export function getSupabase() {
  if (!isSupabaseConfigured) return null;
  if (!_client) _client = createClient(url, anon);
  return _client;
}
