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
    const deploymentId = url.searchParams.get('deploymentId');
    const limit = parseInt(url.searchParams.get('limit') || '100', 10);

    if (!deploymentId) {
      return json({ error: 'Deployment ID is required' }, { status: 400 });
    }

    // Get deployment logs from Railway
    const railway = createRailwayClient(railwayToken);

    try {
      const logs = await railway.getDeploymentLogs(deploymentId, limit);

      return json({
        logs,
        deployment: {
          id: deploymentId,
        },
      });
    } catch (logsError) {
      console.error('Failed to fetch deployment logs:', logsError);

      // Return empty logs instead of failing
      return json({
        logs: [],
        deployment: {
          id: deploymentId,
        },
        message: 'Build logs not available yet or deployment is still in progress',
      });
    }
  } catch (error) {
    console.error('Deployment logs fetch error:', error);

    return json(
      {
        logs: [],
        error: 'Logs fetch failed',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
      },
      { status: 200 }, // Return 200 with empty logs instead of 500
    );
  }
}
