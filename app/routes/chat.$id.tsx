import { json, redirect, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { default as IndexRoute } from './_index';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { getAuthenticatedUser } from '~/lib/supabase/auth';

export async function loader(args: LoaderFunctionArgs) {
  const { request, context, params } = args;
  const env = context.cloudflare.env as any;

  // Optional: Check authentication but don't redirect (Supabase)
  let user = null;
  try {
    const { supabase, headers } = createSupabaseServerClient(request, env);
    const authData = await getAuthenticatedUser(supabase);
    if (authData) {
      user = authData.user;
    }

    return json(
      { id: params.id, user },
      {
        headers: Object.fromEntries(headers),
      }
    );
  } catch (error) {
    console.error('Auth check failed:', error);
    return json({ id: params.id, user: null });
  }
}

export default IndexRoute;
