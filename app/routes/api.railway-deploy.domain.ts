import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createRailwayClient } from '~/lib/services/railwayService';

interface DomainRequest {
  serviceId: string;
  domain: string;
  domainId?: string; // For DELETE requests
}

export async function action({ request, context }: ActionFunctionArgs) {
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

    const body = (await request.json()) as DomainRequest;
    const { serviceId, domain, domainId } = body;

    const railway = createRailwayClient(railwayToken);

    if (request.method === 'POST') {
      // Add domain
      if (!serviceId || !domain) {
        return json({ error: 'Service ID and domain are required' }, { status: 400 });
      }

      const newDomain = await railway.addCustomDomain(serviceId, domain);

      return json({
        success: true,
        domain: newDomain.domain,
        status: newDomain.status,
        id: newDomain.id,
        message: 'Domain added successfully. Configure your DNS with the provided CNAME.',
      });
    } else if (request.method === 'DELETE') {
      // Remove domain
      if (!domainId) {
        return json({ error: 'Domain ID is required' }, { status: 400 });
      }

      const success = await railway.removeCustomDomain(domainId);

      if (success) {
        return json({
          success: true,
          message: 'Domain removed successfully',
        });
      } else {
        throw new Error('Failed to remove domain');
      }
    }

    return json({ error: 'Method not allowed' }, { status: 405 });
  } catch (error) {
    console.error('Domain management error:', error);

    return json(
      {
        error: 'Operation failed',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
      },
      { status: 500 },
    );
  }
}
