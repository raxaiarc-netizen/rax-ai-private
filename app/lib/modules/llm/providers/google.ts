import { BaseProvider } from '../base-provider';
import type { ModelInfo } from '../types';
import type { LanguageModelV1 } from 'ai';
import type { IProviderSetting } from '~/types/model';
import { createGoogleGenerativeAI } from '@ai-sdk/google';

export default class GoogleProvider extends BaseProvider {
    name = 'Google';
    getApiKeyLink = 'https://aistudio.google.com/app/apikey';

    config = {
        apiTokenKey: 'GOOGLE_GENERATIVE_AI_API_KEY',
    };

    staticModels: ModelInfo[] = [
        {
            name: 'gemini-2.5-flash',
            label: 'Gemini 2.5 Flash',
            provider: 'Google',
            maxTokenAllowed: 1000000,
            maxCompletionTokens: 8192,
        },
        {
            name: 'gemini-2.0-flash',
            label: 'Gemini 2.0 Flash',
            provider: 'Google',
            maxTokenAllowed: 1000000,
            maxCompletionTokens: 8192,
        },
        {
            name: 'gemini-1.5-pro',
            label: 'Gemini 1.5 Pro',
            provider: 'Google',
            maxTokenAllowed: 2000000,
            maxCompletionTokens: 8192,
        },
        {
            name: 'gemini-1.5-flash',
            label: 'Gemini 1.5 Flash',
            provider: 'Google',
            maxTokenAllowed: 1000000,
            maxCompletionTokens: 8192,
        },
    ];

    getModelInstance(options: {
        model: string;
        serverEnv: any;
        apiKeys?: Record<string, string>;
        providerSettings?: Record<string, IProviderSetting>;
    }): LanguageModelV1 {
        const { model, serverEnv, apiKeys } = options;

        // Get API key from various sources
        const apiKey =
            apiKeys?.['Google'] ||
            apiKeys?.['GOOGLE_GENERATIVE_AI_API_KEY'] ||
            serverEnv?.GOOGLE_GENERATIVE_AI_API_KEY ||
            import.meta.env?.GOOGLE_GENERATIVE_AI_API_KEY;

        if (!apiKey) {
            throw new Error('Google API key is required. Please set GOOGLE_GENERATIVE_AI_API_KEY');
        }

        const google = createGoogleGenerativeAI({
            apiKey,
        });

        return google(model);
    }
}
