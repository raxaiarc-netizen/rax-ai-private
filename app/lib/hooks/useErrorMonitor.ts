import { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { testRaxFeaturesSettings } from '~/lib/stores/testRaxFeatures';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('ErrorMonitor');

export function useErrorMonitor(params: {
  onErrorDetected: (fixPrompt: string) => void;
  enabled?: boolean;
}) {
  const settings = useStore(testRaxFeaturesSettings);
  const lastErrorTime = useRef(0);

  const enabled = params.enabled ?? settings.enableAutoFix;

  useEffect(() => {
    if (!enabled) return;

    const handleError = (event: ErrorEvent) => {
      const now = Date.now();

      // Prevent spam (10 second cooldown)
      if (now - lastErrorTime.current < 10000) {
        return;
      }

      const error = event.error?.message || event.message;

      if (isAutoFixableError(error)) {
        lastErrorTime.current = now;

        logger.info('Auto-fix triggered for error:', error.substring(0, 100));

        const fixPrompt = `🔧 **Auto-Fix Request**

Your last change introduced an error:

\`\`\`
${error}
\`\`\`

Please analyze this error and fix it immediately. Ensure:
1. The syntax is correct
2. All imports are valid
3. TypeScript types are correct
4. The fix resolves the error`;

        params.onErrorDetected(fixPrompt);
      }
    };

    window.addEventListener('error', handleError);

    // Also listen for unhandled promise rejections
    const handleRejection = (event: PromiseRejectionEvent) => {
      const error = event.reason?.message || String(event.reason);
      if (isAutoFixableError(error)) {
        const now = Date.now();
        if (now - lastErrorTime.current < 10000) return;

        lastErrorTime.current = now;

        logger.info('Auto-fix triggered for promise rejection');

        params.onErrorDetected(`🔧 **Auto-Fix Request**

Error: ${error}

Please fix this error.`);
      }
    };

    window.addEventListener('unhandledrejection', handleRejection);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, [enabled, params]);
}

function isAutoFixableError(error: string): boolean {
  const patterns = [
    'unexpected token',
    'syntax error',
    'cannot find',
    'is not defined',
    'does not exist',
    'is not assignable',
    'module not found',
  ];

  const errorLower = error.toLowerCase();
  return patterns.some((p) => errorLower.includes(p));
}
