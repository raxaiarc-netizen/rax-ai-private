import { BaseProvider } from '../base-provider';
import type { ModelInfo } from '../types';
import type { LanguageModelV1 } from 'ai';
import type { IProviderSetting } from '~/types/model';
import { createOpenAI } from '@ai-sdk/openai';

export default class XAIProvider extends BaseProvider {
  name = 'xAI';
  getApiKeyLink = 'https://console.x.ai/';

  config = {
    apiTokenKey: 'XAI_API_KEY',
    baseUrl: 'https://api.x.ai/v1',
  };

  staticModels: ModelInfo[] = [
    {
      name: 'grok-4-1-fast-non-reasoning',
      label: 'Grok 4.1 Fast (Non-Reasoning)',
      provider: 'xAI',
      maxTokenAllowed: 131072,
      maxCompletionTokens: 32768,
    },
    {
      name: 'grok-2-1212',
      label: 'Grok 2',
      provider: 'xAI',
      maxTokenAllowed: 131072,
      maxCompletionTokens: 32768,
    },
    {
      name: 'grok-vision-beta',
      label: 'Grok Vision (Beta)',
      provider: 'xAI',
      maxTokenAllowed: 8192,
      maxCompletionTokens: 4096,
    },
  ];

  getModelInstance(options: {
    model: string;
    serverEnv: any;
    apiKeys?: Record<string, string>;
    providerSettings?: Record<string, IProviderSetting>;
  }): LanguageModelV1 {
    const { model, serverEnv, apiKeys, providerSettings } = options;

    // Get API key and base URL
    const { apiKey, baseUrl } = this.getProviderBaseUrlAndKey({
      apiKeys,
      providerSettings: providerSettings?.[this.name],
      serverEnv: serverEnv as any,
      defaultBaseUrlKey: 'XAI_BASE_URL',
      defaultApiTokenKey: 'XAI_API_KEY',
    });

    if (!apiKey) {
      throw new Error('xAI API key is required. Please set XAI_API_KEY');
    }

    // xAI uses OpenAI-compatible API
    const xai = createOpenAI({
      apiKey,
      baseURL: baseUrl || this.config.baseUrl,
    });

    return xai(model);
  }
}
