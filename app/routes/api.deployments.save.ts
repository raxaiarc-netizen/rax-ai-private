import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';

interface SaveDeploymentRequest {
  chatId: string;
  url: string;
  deploymentId: string;
  projectId: string;
  deploymentUrl: string;
  domains: string[];
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as {
      DEPLOYMENT_KV?: KVNamespace;
    };

    const kv = env.DEPLOYMENT_KV;

    if (!kv) {
      return json({ error: 'Storage not configured' }, { status: 500 });
    }

    const body = (await request.json()) as SaveDeploymentRequest;
    const { chatId, url, deploymentId, projectId, deploymentUrl, domains } = body;

    if (!chatId || !url || !deploymentId || !projectId) {
      return json({ error: 'Missing required fields' }, { status: 400 });
    }

    const deploymentData = {
      url,
      deploymentId,
      projectId,
      deploymentUrl,
      domains: domains || [],
      updatedAt: new Date().toISOString(),
    };

    // Store in KV with chat ID as key
    await kv.put(`deployment:${chatId}`, JSON.stringify(deploymentData));

    return json({
      success: true,
      message: 'Deployment saved successfully',
    });
  } catch (error) {
    console.error('Save deployment error:', error);

    return json(
      {
        error: 'Failed to save deployment',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
      },
      { status: 500 },
    );
  }
}
