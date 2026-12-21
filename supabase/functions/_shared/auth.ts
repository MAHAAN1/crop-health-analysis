import { createClient } from 'npm:@supabase/supabase-js@2';
export async function authenticated(req: Request) {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return false;
  const token = header.slice(7);
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
  try {
    const { data, error } = await client.auth.getUser(token);
    return !error && !!data.user && !data.user.is_anonymous;
  } catch { return false; }
}
