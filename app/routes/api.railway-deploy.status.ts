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

    if (!deploymentId) {
      return json({ error: 'Deployment ID is required' }, { status: 400 });
    }

    // Get deployment status from Railway
    const railway = createRailwayClient(railwayToken);
    const deployment = await railway.getDeploymentStatus(deploymentId);

    return json({
      status: deployment.status, // INITIALIZING, BUILDING, DEPLOYING, ACTIVE, FAILED, CRASHED, REMOVED
      createdAt: deployment.createdAt,
      updatedAt: deployment.updatedAt,
      meta: deployment.meta,
    });
  } catch (error) {
    console.error('Deployment status check error:', error);

    return json(
      {
        error: 'Status check failed',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
      },
      { status: 500 },
    );
  }
}
