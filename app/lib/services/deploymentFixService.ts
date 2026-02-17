/**
 * Service for automatically fixing deployment errors using Claude AI
 */

interface DeploymentError {
  logs: string[];
  errorMessage: string;
  deploymentId: string;
}

export class DeploymentFixService {
  /**
   * Analyze deployment logs and create a fix request for Claude
   */
  static async analyzeLogs(error: DeploymentError): Promise<string> {
    const { logs, errorMessage } = error;

    // Create a detailed prompt for Claude to analyze and fix the issue
    const prompt = `# Vercel Deployment Failed

## Error Summary
${errorMessage}

## Build Logs
\`\`\`
${logs.join('\n')}
\`\`\`

## Task
Please analyze the build logs above and:
1. Identify the root cause of the deployment failure
2. Fix all issues in the relevant files
3. Ensure the build will succeed on the next deployment

Focus on common issues like:
- Missing dependencies in package.json
- TypeScript/JavaScript errors
- Import/export issues
- Build configuration problems
- Environment variable issues

Please fix the files now.`;

    return prompt;
  }

  /**
   * Send error logs to chat for automatic fixing
   */
  static async sendToChat(error: DeploymentError, appendMessage: (message: any) => void): Promise<void> {
    const fixPrompt = await this.analyzeLogs(error);

    // Use Claude Sonnet 4.5 specifically for fixing
    const messageWithModel = `[Model: claude-sonnet-4-5]\n\n[Provider: Anthropic]\n\n${fixPrompt}`;

    // Send message to chat
    appendMessage({
      role: 'user',
      content: messageWithModel,
    });
  }

  /**
   * Extract error details from logs
   */
  static extractErrorDetails(logs: string[]): {
    errorType: string;
    errorLine: string;
    suggestion: string;
  } {
    const errorPatterns = [
      {
        pattern: /Error: Cannot find module ['"](.+)['"]/,
        type: 'Missing Module',
        suggestion: 'Install the missing package using npm or pnpm',
      },
      {
        pattern: /TypeScript error in (.+):(\d+):(\d+)/,
        type: 'TypeScript Error',
        suggestion: 'Fix the TypeScript error in the specified file',
      },
      {
        pattern: /Module not found: Error: Can't resolve ['"](.+)['"]/,
        type: 'Module Resolution Error',
        suggestion: 'Check the import path and ensure the module exists',
      },
      {
        pattern: /npm ERR!/,
        type: 'NPM Error',
        suggestion: 'Check package.json for issues',
      },
      {
        pattern: /error TS\d+:/,
        type: 'TypeScript Compilation Error',
        suggestion: 'Fix TypeScript compilation errors',
      },
    ];

    for (const log of logs) {
      for (const { pattern, type, suggestion } of errorPatterns) {
        const match = log.match(pattern);
        if (match) {
          return {
            errorType: type,
            errorLine: log,
            suggestion,
          };
        }
      }
    }

    return {
      errorType: 'Unknown Error',
      errorLine: logs[logs.length - 1] || 'No error details available',
      suggestion: 'Review the build logs for more information',
    };
  }
}
