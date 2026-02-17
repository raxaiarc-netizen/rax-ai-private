import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as {
      DEPLOYMENT_KV?: KVNamespace;
    };

    const kv = env.DEPLOYMENT_KV;

    if (!kv) {
      return json({ error: 'Storage not configured' }, { status: 500 });
    }

    const url = new URL(request.url);
    const chatId = url.searchParams.get('chatId');

    if (!chatId) {
      return json({ error: 'Chat ID is required' }, { status: 400 });
    }

    // Get from KV
    const deploymentData = await kv.get(`deployment:${chatId}`, 'json');

    if (!deploymentData) {
      return json({ deployment: null });
    }

    return json({
      deployment: deploymentData,
    });
  } catch (error) {
    console.error('Get deployment error:', error);

    return json(
      {
        error: 'Failed to get deployment',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
        deployment: null,
      },
      { status: 500 },
    );
  }
}
