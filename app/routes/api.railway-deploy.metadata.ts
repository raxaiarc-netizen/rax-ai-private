import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createRailwayClient } from '~/lib/services/railwayService';

interface MetadataRequest {
  serviceId: string;
  environmentId: string;
  metadata: {
    title: string;
    description: string;
    icon: string;
    ogImage: string;
  };
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'PUT') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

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

    const body = (await request.json()) as MetadataRequest;
    const { serviceId, environmentId, metadata } = body;

    if (!serviceId || !environmentId || !metadata) {
      return json({ error: 'Service ID, environment ID, and metadata are required' }, { status: 400 });
    }

    // Update service environment variables for metadata
    const envVars: Record<string, string> = {};

    if (metadata.title) {
      envVars['VITE_APP_TITLE'] = metadata.title;
    }

    if (metadata.description) {
      envVars['VITE_APP_DESCRIPTION'] = metadata.description;
    }

    if (metadata.icon) {
      envVars['VITE_APP_ICON'] = metadata.icon;
    }

    if (metadata.ogImage) {
      envVars['VITE_APP_OG_IMAGE'] = metadata.ogImage;
    }

    const railway = createRailwayClient(railwayToken);
    const success = await railway.updateServiceVariables(serviceId, environmentId, envVars);

    if (success) {
      return json({
        success: true,
        message: 'Metadata updated successfully. Redeploy to apply changes.',
      });
    } else {
      throw new Error('Failed to update metadata');
    }
  } catch (error) {
    console.error('Metadata update error:', error);

    return json(
      {
        error: 'Update failed',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
      },
      { status: 500 },
    );
  }
}
