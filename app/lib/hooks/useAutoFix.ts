/**
 * Auto-Fix Hook
 * Automatically detects errors and triggers AI to fix them
 */

import { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { workbenchStore } from '~/lib/stores/workbench';
import { testRaxFeaturesSettings } from '~/lib/stores/testRaxFeatures';
import { detectProblems, shouldTriggerAutoFix, createProblemFixPrompt } from '~/lib/autofix/problemDetection';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('AutoFix');

export function useAutoFix(options: {
  onAutoFixTriggered?: (fixPrompt: string) => void;
  enabled?: boolean;
}) {
  const settings = useStore(testRaxFeaturesSettings);
  const lastErrorTime = useRef<number>(0);
  const autoFixInProgress = useRef<boolean>(false);
  
  const enabled = options.enabled !== undefined ? options.enabled : settings.enableAutoFix;
  
  useEffect(() => {
    if (!enabled) {
      return;
    }
    
    // Monitor for build errors from WebContainer
    const handleBuildError = async (error: string) => {
      // Prevent duplicate auto-fix attempts
      const now = Date.now();
      if (now - lastErrorTime.current < 5000) {
        logger.debug('Skipping auto-fix - too soon after last error');
        return;
      }
      
      if (autoFixInProgress.current) {
        logger.debug('Auto-fix already in progress');
        return;
      }
      
      lastErrorTime.current = now;
      autoFixInProgress.current = true;
      
      try {
        // Parse error to extract file and problem
        const problem = parseViteError(error);
        if (!problem) {
          logger.warn('Could not parse error for auto-fix');
          return;
        }
        
        logger.info('Auto-fix triggered for:', problem.file);
        
        // Create fix prompt
        const fixPrompt = `I'm getting this error after your last change:

\`\`\`
${error}
\`\`\`

File: ${problem.file}
Line: ${problem.line}
Error: ${problem.message}

Please fix this error immediately. Analyze the code in ${problem.file} and provide the corrected version.`;
        
        // Trigger auto-fix callback
        if (options.onAutoFixTriggered) {
          options.onAutoFixTriggered(fixPrompt);
        }
      } catch (err) {
        logger.error('Auto-fix error:', err);
      } finally {
        setTimeout(() => {
          autoFixInProgress.current = false;
        }, 2000);
      }
    };
    
    // Listen for terminal output that contains errors
    const handleTerminalOutput = (output: string) => {
      if (!enabled) return;
      
      // Check for common error patterns
      if (
        output.includes('error') ||
        output.includes('Error:') ||
        output.includes('SyntaxError') ||
        output.includes('TypeError') ||
        output.includes('unexpected token') ||
        output.includes('Cannot find')
      ) {
        handleBuildError(output);
      }
    };
    
    // Attach listener (this is a simplified version - you'd need to connect to actual terminal output)
    // In a real implementation, this would listen to WebContainer terminal events
    
    return () => {
      // Cleanup
    };
  }, [enabled, options]);
  
  return {
    enabled,
    triggerManualFix: async (files: Map<string, string>) => {
      const report = await detectProblems(files);
      
      if (shouldTriggerAutoFix(report, {
        enableAutoFix: settings.enableAutoFix,
        autoFixThreshold: settings.autoFixThreshold,
      })) {
        const fixPrompt = createProblemFixPrompt(report);
        if (options.onAutoFixTriggered) {
          options.onAutoFixTriggered(fixPrompt);
        }
      }
    },
  };
}

/**
 * Parse Vite/build error to extract useful information
 */
function parseViteError(error: string): {
  file: string;
  line: number;
  message: string;
} | null {
  // Match patterns like:
  // /home/project/components/TodoStats.tsx:5:2: error message
  // /home/project/components/TodoStats.tsx: Unexpected token (5:2)
  
  const patterns = [
    /([^:\s]+\.(?:tsx?|jsx?)):(\d+):(\d+)[:\s]+(.+)/,  // file:line:col: error
    /([^:\s]+\.(?:tsx?|jsx?)):\s+(.+)\((\d+):(\d+)\)/,  // file: error (line:col)
    /\[plugin:[^\]]+\]\s+([^:\s]+\.(?:tsx?|jsx?)):\s+(.+)/,  // [plugin] file: error
  ];
  
  for (const pattern of patterns) {
    const match = error.match(pattern);
    if (match) {
      let file, line, message;
      
      if (pattern === patterns[0]) {
        [, file, line,, message] = match;
      } else if (pattern === patterns[1]) {
        [, file, message, line] = match;
      } else {
        [, file, message] = match;
        line = '0';
      }
      
      return {
        file: file.replace('/home/project/', ''),
        line: parseInt(line),
        message: message.trim(),
      };
    }
  }
  
  return null;
}
