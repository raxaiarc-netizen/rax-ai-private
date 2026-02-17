/**
 * Terminal Watcher API Endpoint
 * 
 * This endpoint is called by the TerminalWatcherService to analyze terminal output
 * and decide what commands to run next.
 */

import { type ActionFunctionArgs } from '@remix-run/cloudflare';
import { streamText } from '~/lib/.server/llm/stream-text';
import type { WatcherLLMRequest, WatcherLLMResponse } from '~/types/watcher';
import { getWatcherPrompt } from '~/lib/common/prompts/watcher-prompt';
import { createScopedLogger } from '~/utils/logger';
import { DEFAULT_MODEL, DEFAULT_PROVIDER } from '~/utils/constants';


const logger = createScopedLogger('api.watcher');

function parseCookies(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  const items = cookieHeader.split(';').map((cookie) => cookie.trim());

  items.forEach((item) => {
    const [name, ...rest] = item.split('=');
    if (name && rest) {
      const decodedName = decodeURIComponent(name.trim());
      const decodedValue = decodeURIComponent(rest.join('=').trim());
      cookies[decodedName] = decodedValue;
    }
  });

  return cookies;
}

export async function action({ context, request }: ActionFunctionArgs) {
  try {
    // Parse request
    const watcherRequest = await request.json<WatcherLLMRequest>();

    // Get API keys and provider settings from cookies
    const cookieHeader = request.headers.get('Cookie');
    const apiKeys = JSON.parse(parseCookies(cookieHeader || '').apiKeys || '{}');
    const providerSettings = JSON.parse(parseCookies(cookieHeader || '').providers || '{}');



    // Build watcher-specific prompt
    const watcherPrompt = getWatcherPrompt(
      watcherRequest.terminalOutput,
      watcherRequest.previousCommands,
      watcherRequest.errorCount,
      watcherRequest.context
    );

    // Force Grok 4.1 Fast for watcher (fast, cost-effective)
    // Read from environment only
    const XAI_API_KEY = context.cloudflare?.env?.XAI_API_KEY;

    if (!XAI_API_KEY) {
      logger.error('Missing XAI_API_KEY in environment');
      throw new Error('Watcher configuration error: Missing xAI API Key');
    }

    // Override provider settings to use xAI/Grok
    const watcherApiKeys = {
      ...apiKeys,
      xAI: XAI_API_KEY,
      XAI_API_KEY: XAI_API_KEY,
    };

    const watcherProviderSettings = {
      ...providerSettings,
      xAI: {
        ...providerSettings?.xAI,
        enabled: true,
      },
    };

    // Call LLM with watcher mode, forcing Grok 4.1 Fast (Non-Reasoning)
    const result = await streamText({
      messages: [
        {
          role: 'user',
          // Prepend model selection to force Grok 4.1 Fast
          content: `[Model: grok-4-1-fast-non-reasoning]\n\n[Provider: xAI]\n\n${watcherPrompt}`,
        },
      ],
      env: context.cloudflare?.env as any,
      apiKeys: watcherApiKeys,
      providerSettings: watcherProviderSettings,
      contextOptimization: false,
      chatMode: 'watcher', // Use watcher mode - no system prompt added
    });

    // Collect the full response
    let fullResponse = '';
    for await (const chunk of result.textStream) {
      fullResponse += chunk;
    }

    // Get token usage from the result
    const usage = await result.usage;
    const promptTokens = usage?.promptTokens || 0;
    const completionTokens = usage?.completionTokens || 0;
    const totalTokens = usage?.totalTokens || 0;

    // Deduct credits if user is authenticated
    // Credit deduction disabled for watcher
    // if (userId && creditService && totalTokens > 0) { ... }

    // Parse the response to extract watcher actions
    const parsedResponse = parseWatcherResponse(fullResponse);

    // Return the parsed response with token usage
    return new Response(JSON.stringify({
      ...parsedResponse,
      tokenUsage: {
        promptTokens,
        completionTokens,
        totalTokens,
      }
    }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    logger.error('Watcher API error', {
      error,
      errorMessage: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    });

    return new Response(
      JSON.stringify({
        error: true,
        message: error instanceof Error ? error.message : 'Unknown error',
        action: 'continue', // Safe fallback
        reason: 'Error occurred, continuing to monitor',
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );
  }
}

/**
 * Parse watcher response from LLM
 * Extracts XML tags to determine action
 * Note: Handles both singular and plural tag variations, whitespace, and formatting issues
 */
function parseWatcherResponse(response: string): WatcherLLMResponse {
  // Clean up response: remove extra spaces within tags
  const cleanedResponse = response.replace(/<\s*(\/?)\s*([a-zA-Z]+)\s*>/g, '<$1$2>');

  // Extract command (handles both watcherCommand and watchersCommand)
  const commandMatch = cleanedResponse.match(/<\s*watchers?Command\s*>(.*?)<\s*\/\s*watchers?Command\s*>/si);
  if (commandMatch) {
    const command = commandMatch[1].trim();
    const reasonMatch = cleanedResponse.match(/<\s*watchers?Reason\s*>(.*?)<\s*\/\s*watchers?Reason\s*>/si);
    const reason = reasonMatch ? reasonMatch[1].trim() : 'Executing command';


    return {
      action: 'command',
      command,
      reason,
      analysis: response,
      confidence: 0.8,
    };
  }

  // Extract complete (handles both watcherComplete and watchersComplete)
  const completeMatch = cleanedResponse.match(/<\s*watchers?Complete\s*>(.*?)<\s*\/\s*watchers?Complete\s*>/si);
  if (completeMatch) {
    const reasonMatch = cleanedResponse.match(/<\s*watchers?Reason\s*>(.*?)<\s*\/\s*watchers?Reason\s*>/si);
    const reason = reasonMatch ? reasonMatch[1].trim() : 'Application running successfully';


    return {
      action: 'complete',
      reason,
      analysis: response,
      confidence: 0.9,
    };
  }

  // Extract error (handles both watcherError and watchersError)
  const errorMatch = cleanedResponse.match(/<\s*watchers?Error\s*>(.*?)<\s*\/\s*watchers?Error\s*>/si);
  if (errorMatch) {
    const error = errorMatch[1].trim();
    const reasonMatch = cleanedResponse.match(/<\s*watchers?Reason\s*>(.*?)<\s*\/\s*watchers?Reason\s*>/si);
    const reason = reasonMatch ? reasonMatch[1].trim() : error;


    return {
      action: 'error',
      reason,
      analysis: response,
      confidence: 0.7,
    };
  }

  // Extract continue (handles both watcherContinue and watchersContinue)
  const continueMatch = cleanedResponse.match(/<\s*watchers?Continue\s*\/\s*>/i);
  if (continueMatch) {
    const reasonMatch = cleanedResponse.match(/<\s*watchers?Reason\s*>(.*?)<\s*\/\s*watchers?Reason\s*>/si);
    const reason = reasonMatch ? reasonMatch[1].trim() : 'Continuing to monitor';


    return {
      action: 'continue',
      reason,
      analysis: response,
      nextCheck: 5000, // Check again in 5 seconds
      confidence: 0.6,
    };
  }

  // Default: continue monitoring
  logger.warn('⚠️ Could not parse watcher response, defaulting to continue', { responsePreview: response.substring(0, 200) });

  return {
    action: 'continue',
    reason: 'No clear action detected, continuing to monitor',
    analysis: response,
    nextCheck: 5000,
    confidence: 0.3,
  };
}
