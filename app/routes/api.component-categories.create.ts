import { json, type ActionFunctionArgs } from '@remix-run/cloudflare';

/**
 * Category creation is disabled for users.
 * Categories are now fixed and predefined in the database.
 * See migration: 017_add_fixed_categories.sql
 */
export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  // Return forbidden error - categories are now fixed
  return json(
    { 
      error: 'Category creation is disabled. Please select from existing categories.' 
    }, 
    { status: 403 }
  );
}

