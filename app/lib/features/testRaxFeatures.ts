/**
 * Test-Rax Features Integration
 * Brings Test-Rax features to Web-Rax:
 * 1. Git-style versioning
 * 2. Security risk detection
 * 3. Auto-fix problems
 * 4. Configurable build commands
 */

import { createCommit, getFileHistory, type FileCommit } from '../versioning/gitStyleVersioning';
import { scanForSecurityRisks, formatSecurityRisks, type SecurityScanResult } from '../security/riskDetection';
import { detectProblems, shouldTriggerAutoFix, createProblemFixPrompt, formatProblemReport, type ProblemReport } from '../autofix/problemDetection';
import { generateBuildConfig, detectFramework, detectMonorepo, type BuildConfig } from '../projects/buildCommands';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('TestRaxFeatures');

export interface FeatureResult {
  success: boolean;
  data?: any;
  error?: string;
}

/**
 * Create a git-style commit for file changes
 */
export function createFileCommit(params: {
  chatId: string;
  messageId: string;
  files: Map<string, { oldContent: string; newContent: string }>;
  commitMessage: string;
}): FeatureResult {
  try {
    const commit = createCommit(params);
    
    logger.info(`Created commit ${commit.id} with ${commit.files.length} files`);
    
    return {
      success: true,
      data: commit,
    };
  } catch (error) {
    logger.error('Failed to create commit:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Get version history for files
 */
export function getVersionHistory(commits: FileCommit[], filePath?: string): FeatureResult {
  try {
    if (filePath) {
      const history = getFileHistory(commits, filePath);
      return {
        success: true,
        data: history,
      };
    }
    
    // Return all commits sorted by timestamp
    const sortedCommits = commits.sort((a, b) => b.timestamp - a.timestamp);
    return {
      success: true,
      data: sortedCommits,
    };
  } catch (error) {
    logger.error('Failed to get version history:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Scan for security risks
 */
export function scanSecurityRisks(params: {
  files: Map<string, string>;
  sqlQueries?: string[];
  packages?: string[];
  envVars?: string[];
}): FeatureResult {
  try {
    const result = scanForSecurityRisks(params);
    
    if (result.hasRisks) {
      logger.warn(`Found ${result.criticalCount} critical and ${result.warningCount} warning security risks`);
    } else {
      logger.info('No security risks detected');
    }
    
    return {
      success: true,
      data: result,
    };
  } catch (error) {
    logger.error('Failed to scan security risks:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Detect and auto-fix problems
 */
export async function detectAndFixProblems(params: {
  files: Map<string, string>;
  autoFixEnabled: boolean;
  autoFixThreshold: number;
}): Promise<FeatureResult> {
  try {
    const problems = await detectProblems(params.files);
    
    logger.info(`Detected ${problems.errorCount} errors and ${problems.warningCount} warnings`);
    
    const shouldFix = shouldTriggerAutoFix(problems, {
      enableAutoFix: params.autoFixEnabled,
      autoFixThreshold: params.autoFixThreshold,
    });
    
    let fixPrompt: string | undefined;
    if (shouldFix) {
      fixPrompt = createProblemFixPrompt(problems);
      logger.info('Auto-fix triggered, generated fix prompt');
    }
    
    return {
      success: true,
      data: {
        problems,
        shouldFix,
        fixPrompt,
      },
    };
  } catch (error) {
    logger.error('Failed to detect problems:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Generate build configuration for project
 */
export function generateProjectBuildConfig(projectId: string, files: Map<string, string>): FeatureResult {
  try {
    const config = generateBuildConfig(projectId, files);
    const framework = detectFramework(files);
    const monorepo = detectMonorepo(files);
    
    logger.info(`Generated build config for ${framework.framework} project`, {
      packageManager: config.packageManager,
      isMonorepo: monorepo.isMonorepo,
    });
    
    return {
      success: true,
      data: {
        config,
        framework: framework.framework,
        monorepo,
      },
    };
  } catch (error) {
    logger.error('Failed to generate build config:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Format security risks for user display
 */
export function formatSecurityRisksForUser(result: SecurityScanResult): string {
  return formatSecurityRisks(result);
}

/**
 * Format problem report for user display
 */
export function formatProblemsForUser(report: ProblemReport): string {
  return formatProblemReport(report);
}

/**
 * Check if Test-Rax features are available
 */
export function getFeaturesStatus(): {
  gitVersioning: boolean;
  securityScanning: boolean;
  autoFix: boolean;
  configurableBuild: boolean;
} {
  return {
    gitVersioning: true,
    securityScanning: true,
    autoFix: true,
    configurableBuild: true,
  };
}

/**
 * Complete workflow: analyze AI changes and apply all Test-Rax features
 */
export async function analyzeAIChanges(params: {
  chatId: string;
  messageId: string;
  files: Map<string, { oldContent: string; newContent: string }>;
  commitMessage: string;
  autoFixEnabled: boolean;
  autoFixThreshold: number;
}): Promise<{
  commit?: FileCommit;
  security?: SecurityScanResult;
  problems?: ProblemReport;
  shouldAutoFix?: boolean;
  autoFixPrompt?: string;
  buildConfig?: BuildConfig;
}> {
  const results: any = {};
  
  // 1. Create git-style commit
  const commitResult = createFileCommit({
    chatId: params.chatId,
    messageId: params.messageId,
    files: params.files,
    commitMessage: params.commitMessage,
  });
  if (commitResult.success) {
    results.commit = commitResult.data;
  }
  
  // 2. Scan for security risks
  const newFilesContent = new Map<string, string>();
  for (const [path, { newContent }] of params.files.entries()) {
    if (newContent) {
      newFilesContent.set(path, newContent);
    }
  }
  
  const securityResult = scanSecurityRisks({ files: newFilesContent });
  if (securityResult.success) {
    results.security = securityResult.data;
  }
  
  // 3. Detect problems and check if auto-fix should trigger
  const problemsResult = await detectAndFixProblems({
    files: newFilesContent,
    autoFixEnabled: params.autoFixEnabled,
    autoFixThreshold: params.autoFixThreshold,
  });
  if (problemsResult.success) {
    results.problems = problemsResult.data.problems;
    results.shouldAutoFix = problemsResult.data.shouldFix;
    results.autoFixPrompt = problemsResult.data.fixPrompt;
  }
  
  // 4. Generate build config (on first file change)
  if (newFilesContent.has('package.json')) {
    const buildConfigResult = generateProjectBuildConfig(params.chatId, newFilesContent);
    if (buildConfigResult.success) {
      results.buildConfig = buildConfigResult.data.config;
    }
  }
  
  return results;
}
