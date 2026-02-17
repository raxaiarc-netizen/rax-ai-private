import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createRailwayClient } from '~/lib/services/railwayService';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as {
      RAILWAY_API_TOKEN?: string;
    };

    const railwayToken = env.RAILWAY_API_TOKEN;

    if (!railwayToken) {
      return json(
        {
          error: 'Railway API token not configured',
        },
        { status: 500 },
      );
    }

    const url = new URL(request.url);
    const serviceId = url.searchParams.get('serviceId');

    if (!serviceId) {
      return json({ error: 'Service ID is required' }, { status: 400 });
    }

    // Get service domains from Railway
    const railway = createRailwayClient(railwayToken);
    const domains = await railway.listServiceDomains(serviceId);

    return json({
      domains: domains.map((d) => ({
        id: d.id,
        domain: d.domain,
        status: d.status,
        createdAt: d.createdAt,
      })),
    });
  } catch (error) {
    console.error('Domains fetch error:', error);

    return json(
      {
        error: 'Failed to fetch domains',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
        domains: [],
      },
      { status: 500 },
    );
  }
}
