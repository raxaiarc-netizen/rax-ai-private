import { json } from '@remix-run/cloudflare';
import type { LoaderFunctionArgs } from '@remix-run/cloudflare';
import { getTemplateService } from '~/lib/services/templateService';
import { TEMPLATES_CONFIG } from '~/utils/constants';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const url = new URL(request.url);
    const category = url.searchParams.get('category');
    const search = url.searchParams.get('search');
    const tags = url.searchParams.get('tags')?.split(',').filter(Boolean);

    // Access GitHub token from environment
    const githubToken =
      context?.cloudflare?.env?.GITHUB_TOKEN ||
      (typeof process !== 'undefined' ? process.env?.GITHUB_TOKEN : undefined) ||
      (typeof process !== 'undefined' ? process.env?.VITE_GITHUB_ACCESS_TOKEN : undefined) ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_GITHUB_ACCESS_TOKEN : undefined);

    const templateService = getTemplateService();
    
    // Fetch all templates from the organization
    const allTemplates = await templateService.fetchOrgTemplates(
      TEMPLATES_CONFIG.GITHUB_ORG,
      githubToken
    );

    // Apply filters if provided
    const filteredTemplates = templateService.filterTemplates(allTemplates, {
      category: category || undefined,
      search: search || undefined,
      tags: tags || undefined,
    });

    return json({
      templates: filteredTemplates,
      total: filteredTemplates.length,
      organization: TEMPLATES_CONFIG.GITHUB_ORG,
    });
  } catch (error) {
    console.error('[Templates API] Error fetching templates list:', error);
    
    let errorMessage = 'Failed to fetch templates';
    let details = error instanceof Error ? error.message : String(error);
    
    if (details.includes('404') || details.includes('not found')) {
      errorMessage = 'GitHub organization not found';
      details += '. Verify the organization exists and is public.';
    } else if (details.includes('403') || details.includes('rate limit')) {
      errorMessage = 'GitHub API rate limit exceeded';
      details += '. Add GITHUB_TOKEN to your environment variables.';
    }

    return json(
      {
        error: errorMessage,
        details,
        templates: [],
        total: 0,
      },
      { status: 500 }
    );
  }
}
