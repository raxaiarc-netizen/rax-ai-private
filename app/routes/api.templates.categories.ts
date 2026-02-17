import { json } from '@remix-run/cloudflare';
import { getTemplateService } from '~/lib/services/templateService';

export async function loader() {
  try {
    const templateService = getTemplateService();
    const categories = templateService.getCategories();

    return json({
      categories,
      total: categories.length,
    });
  } catch (error) {
    console.error('Error fetching template categories:', error);
    
    return json(
      {
        error: 'Failed to fetch categories',
        details: error instanceof Error ? error.message : String(error),
        categories: [],
        total: 0,
      },
      { status: 500 }
    );
  }
}
