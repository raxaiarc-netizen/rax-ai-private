import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SubdomainRouter } from '../subdomainRouter';

// Mock environment for testing
const createMockEnv = (): Env => ({
  USER_APPS_DOMAIN: 'rax.diy',
  USER_APP_REGISTRY: {
    get: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(),
    getWithMetadata: vi.fn(),
  } as any,
  USER_APP_HANDLERS: {
    get: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(),
    getWithMetadata: vi.fn(),
  } as any,
  USER_APP_ENV_VARS: {
    get: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(),
    getWithMetadata: vi.fn(),
  } as any,
  CLOUDFLARE_API_TOKEN: 'test-token',
  CLOUDFLARE_ACCOUNT_ID: 'test-account',
  CLOUDFLARE_PAGES_PROJECT_NAME: 'test-project',
  DEPLOYMENT_KV: {} as any,
  BUILD_CACHE: {} as any,
} as any);

describe('SubdomainRouter', () => {
  let router: SubdomainRouter;
  let mockEnv: Env;

  beforeEach(() => {
    router = new SubdomainRouter();
    mockEnv = createMockEnv();
  });

  describe('Subdomain Extraction', () => {
    it('should extract subdomain from hostname', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      // Mock KV to return app ID
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      
      await router.route(request, mockEnv);
      
      // Verify subdomain was resolved
      expect(mockEnv.USER_APP_REGISTRY.get).toHaveBeenCalledWith('subdomain:app123');
    });

    it('should handle preview domains', async () => {
      const request = new Request('https://app123.preview.rax.diy/api/test');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      
      await router.route(request, mockEnv);
      
      // Should resolve app123 from preview subdomain
      expect(mockEnv.USER_APP_REGISTRY.get).toHaveBeenCalledWith('subdomain:app123');
    });

    it('should return error for invalid subdomain', async () => {
      const request = new Request('https://rax.diy/api/test');
      
      const response = await router.route(request, mockEnv);
      
      expect(response.status).toBe(400);
      const text = await response.text();
      expect(text).toContain('Invalid subdomain');
    });
  });

  describe('App ID Resolution', () => {
    it('should resolve app ID from subdomain', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue('export const fetch = () => new Response("ok")');
      
      await router.route(request, mockEnv);
      
      expect(mockEnv.USER_APP_REGISTRY.get).toHaveBeenCalledWith('subdomain:app123');
    });

    it('should return 404 for non-existent app', async () => {
      const request = new Request('https://nonexistent.rax.diy/api/test');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue(null);
      
      const response = await router.route(request, mockEnv);
      
      expect(response.status).toBe(404);
      const text = await response.text();
      expect(text).toContain('App not found');
    });
  });

  describe('Backend Handler Execution', () => {
    it('should execute backend handler for /api/ paths', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      const handlerCode = `
        export const fetch = (request, env) => {
          return new Response('Hello from handler');
        };
      `;
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue(handlerCode);
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue('{}');
      
      const response = await router.route(request, mockEnv);
      
      expect(mockEnv.USER_APP_HANDLERS.get).toHaveBeenCalledWith('handler:test-app-id');
      expect(mockEnv.USER_APP_ENV_VARS.get).toHaveBeenCalledWith('env:test-app-id');
    });

    it('should return 404 if no backend handler exists', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue(null);
      
      const response = await router.route(request, mockEnv);
      
      expect(response.status).toBe(404);
      const body = await response.json();
      expect(body.error).toContain('No backend handler configured');
    });

    it('should handle handler execution errors', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      const badHandlerCode = `
        export const fetch = () => {
          throw new Error('Handler error');
        };
      `;
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue(badHandlerCode);
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue('{}');
      
      const response = await router.route(request, mockEnv);
      
      expect(response.status).toBe(500);
      const body = await response.json();
      expect(body.error).toContain('Handler execution failed');
    });
  });

  describe('Environment Variable Injection', () => {
    it('should inject environment variables into handler', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      const handlerCode = `
        export const fetch = (request, env) => {
          return new Response(JSON.stringify({ apiKey: env.API_KEY }));
        };
      `;
      
      const envVars = JSON.stringify({
        API_KEY: 'test-key-123',
        DATABASE_URL: 'postgres://localhost',
      });
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue(handlerCode);
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue(envVars);
      
      const response = await router.route(request, mockEnv);
      
      expect(mockEnv.USER_APP_ENV_VARS.get).toHaveBeenCalledWith('env:test-app-id');
    });

    it('should handle missing environment variables gracefully', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      const handlerCode = `
        export const fetch = () => new Response('ok');
      `;
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue(handlerCode);
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue(null);
      
      const response = await router.route(request, mockEnv);
      
      // Should still execute handler with empty env
      expect(response.status).not.toBe(500);
    });
  });

  describe('Routing Logic', () => {
    it('should route /api/ paths to backend handler', async () => {
      const request = new Request('https://app123.rax.diy/api/users');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue('export const fetch = () => new Response("ok")');
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue('{}');
      
      await router.route(request, mockEnv);
      
      expect(mockEnv.USER_APP_HANDLERS.get).toHaveBeenCalled();
    });

    it('should route /_backend/ paths to backend handler', async () => {
      const request = new Request('https://app123.rax.diy/_backend/function');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue('export const fetch = () => new Response("ok")');
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue('{}');
      
      await router.route(request, mockEnv);
      
      expect(mockEnv.USER_APP_HANDLERS.get).toHaveBeenCalled();
    });

    it('should not route frontend paths to backend handler', async () => {
      const request = new Request('https://app123.rax.diy/index.html');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      
      const response = await router.route(request, mockEnv);
      
      // Should not call handler for frontend paths
      expect(mockEnv.USER_APP_HANDLERS.get).not.toHaveBeenCalled();
      expect(response.status).toBe(404); // Frontend should be served by Pages
    });
  });

  describe('Error Handling', () => {
    it('should handle KV errors gracefully', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockRejectedValue(new Error('KV error'));
      
      const response = await router.route(request, mockEnv);
      
      expect(response.status).toBe(404);
    });

    it('should handle malformed handler code', async () => {
      const request = new Request('https://app123.rax.diy/api/test');
      
      const badCode = 'this is not valid javascript {{{';
      
      vi.mocked(mockEnv.USER_APP_REGISTRY.get).mockResolvedValue('test-app-id');
      vi.mocked(mockEnv.USER_APP_HANDLERS.get).mockResolvedValue(badCode);
      vi.mocked(mockEnv.USER_APP_ENV_VARS.get).mockResolvedValue('{}');
      
      const response = await router.route(request, mockEnv);
      
      expect(response.status).toBe(500);
    });
  });
});
