/**
 * Automatic Problem Detection and Fixing
 * Detects TypeScript/ESLint errors and sends them to AI for fixing
 * Similar to Test-Rax's auto-fix system
 */

import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('AutoFix');

export interface Problem {
  id: string;
  file: string;
  line: number;
  column: number;
  message: string;
  severity: 'error' | 'warning' | 'info';
  code?: string;
  source: 'typescript' | 'eslint' | 'runtime';
}

export interface ProblemReport {
  problems: Problem[];
  errorCount: number;
  warningCount: number;
  timestamp: number;
}

/**
 * Check for TypeScript/ESLint problems in files
 */
export async function detectProblems(files: Map<string, string>): Promise<ProblemReport> {
  const problems: Problem[] = [];
  
  for (const [filePath, content] of files.entries()) {
    // Check TypeScript errors
    const tsProblems = await checkTypeScriptErrors(filePath, content);
    problems.push(...tsProblems);
    
    // Check common code issues
    const codeProblems = checkCodeIssues(filePath, content);
    problems.push(...codeProblems);
  }
  
  const errorCount = problems.filter(p => p.severity === 'error').length;
  const warningCount = problems.filter(p => p.severity === 'warning').length;
  
  return {
    problems,
    errorCount,
    warningCount,
    timestamp: Date.now(),
  };
}

/**
 * Check for TypeScript errors
 */
async function checkTypeScriptErrors(filePath: string, content: string): Promise<Problem[]> {
  const problems: Problem[] = [];
  const lines = content.split('\n');
  
  // Common TypeScript error patterns
  const errorPatterns = [
    {
      pattern: /Cannot find name ['"](.+)['"]/,
      message: (match: RegExpMatchArray) => `Variable '${match[1]}' is not defined`,
      code: 'TS2304',
    },
    {
      pattern: /Property ['"](.+)['"] does not exist on type/,
      message: (match: RegExpMatchArray) => `Property '${match[1]}' does not exist`,
      code: 'TS2339',
    },
    {
      pattern: /Type ['"](.+)['"] is not assignable to type ['"](.+)['"]/,
      message: (match: RegExpMatchArray) => `Type mismatch: ${match[1]} vs ${match[2]}`,
      code: 'TS2322',
    },
    {
      pattern: /Argument of type ['"](.+)['"] is not assignable/,
      message: (match: RegExpMatchArray) => `Invalid argument type: ${match[1]}`,
      code: 'TS2345',
    },
  ];
  
  lines.forEach((line, index) => {
    for (const { pattern, message, code } of errorPatterns) {
      const match = line.match(pattern);
      if (match) {
        problems.push({
          id: `${filePath}:${index + 1}:${code}`,
          file: filePath,
          line: index + 1,
          column: 0,
          message: message(match),
          severity: 'error',
          code,
          source: 'typescript',
        });
      }
    }
  });
  
  return problems;
}

/**
 * Check for common code issues
 */
function checkCodeIssues(filePath: string, content: string): Problem[] {
  const problems: Problem[] = [];
  const lines = content.split('\n');
  
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    
    // Unused imports
    if (/^import .* from ['"][^'"]+['"];?\s*$/.test(line)) {
      // This is a simplification - real detection would need AST analysis
      // For now, we'll skip this check
    }
    
    // Missing semicolons
    if (
      /^[^/]*[a-zA-Z0-9_)}\]]\s*$/.test(line) &&
      !line.trim().endsWith(';') &&
      !line.trim().endsWith('{') &&
      !line.trim().endsWith(',') &&
      !line.trim().startsWith('//') &&
      !line.trim().startsWith('*')
    ) {
      problems.push({
        id: `${filePath}:${lineNumber}:semicolon`,
        file: filePath,
        line: lineNumber,
        column: line.length,
        message: 'Missing semicolon',
        severity: 'warning',
        source: 'eslint',
      });
    }
    
    // Console.log in production
    if (/console\.(log|debug|info)/.test(line) && !line.trim().startsWith('//')) {
      problems.push({
        id: `${filePath}:${lineNumber}:console`,
        file: filePath,
        line: lineNumber,
        column: line.indexOf('console'),
        message: 'Remove console.log statements',
        severity: 'warning',
        source: 'eslint',
      });
    }
    
    // Debugger statements
    if (/debugger;?/.test(line) && !line.trim().startsWith('//')) {
      problems.push({
        id: `${filePath}:${lineNumber}:debugger`,
        file: filePath,
        line: lineNumber,
        column: line.indexOf('debugger'),
        message: 'Remove debugger statement',
        severity: 'error',
        source: 'eslint',
      });
    }
    
    // var instead of let/const
    if (/^\s*var\s+\w+/.test(line) && !line.trim().startsWith('//')) {
      problems.push({
        id: `${filePath}:${lineNumber}:var`,
        file: filePath,
        line: lineNumber,
        column: line.indexOf('var'),
        message: 'Use let or const instead of var',
        severity: 'warning',
        source: 'eslint',
      });
    }
  });
  
  return problems;
}

/**
 * Create a prompt for AI to fix problems
 */
export function createProblemFixPrompt(report: ProblemReport): string {
  if (report.problems.length === 0) {
    return '';
  }
  
  const lines: string[] = [
    '🔧 **Auto-Fix Request**',
    '',
    `Detected ${report.errorCount} errors and ${report.warningCount} warnings.`,
    '',
    '**Problems to fix:**',
    '',
  ];
  
  // Group problems by file
  const problemsByFile = new Map<string, Problem[]>();
  for (const problem of report.problems) {
    if (!problemsByFile.has(problem.file)) {
      problemsByFile.set(problem.file, []);
    }
    problemsByFile.get(problem.file)!.push(problem);
  }
  
  for (const [file, problems] of problemsByFile.entries()) {
    lines.push(`**${file}:**`);
    for (const problem of problems) {
      const icon = problem.severity === 'error' ? '❌' : '⚠️';
      lines.push(`${icon} Line ${problem.line}: ${problem.message}`);
      if (problem.code) {
        lines.push(`   Code: ${problem.code}`);
      }
    }
    lines.push('');
  }
  
  lines.push('**Instructions:**');
  lines.push('1. Fix all errors first (marked with ❌)');
  lines.push('2. Then fix warnings (marked with ⚠️)');
  lines.push('3. Use the appropriate file modification tags');
  lines.push('4. Test that your fixes resolve the issues');
  lines.push('');
  lines.push('Please fix these problems now.');
  
  return lines.join('\n');
}

/**
 * Check if auto-fix should be triggered
 */
export function shouldTriggerAutoFix(report: ProblemReport, settings: { enableAutoFix: boolean; autoFixThreshold: number }): boolean {
  if (!settings.enableAutoFix) {
    return false;
  }
  
  // Only trigger if we have errors (not just warnings)
  if (report.errorCount === 0) {
    return false;
  }
  
  // Don't trigger if too many errors (might be a bigger issue)
  if (report.errorCount > settings.autoFixThreshold) {
    logger.warn(`Too many errors (${report.errorCount}) to auto-fix. Threshold: ${settings.autoFixThreshold}`);
    return false;
  }
  
  return true;
}

/**
 * Format problem report for display
 */
export function formatProblemReport(report: ProblemReport): string {
  if (report.problems.length === 0) {
    return '✅ No problems detected';
  }
  
  const lines: string[] = [
    `📊 Found ${report.errorCount} errors and ${report.warningCount} warnings`,
    '',
  ];
  
  // Group by severity
  const errors = report.problems.filter(p => p.severity === 'error');
  const warnings = report.problems.filter(p => p.severity === 'warning');
  
  if (errors.length > 0) {
    lines.push('**Errors:**');
    for (const error of errors.slice(0, 10)) {
      lines.push(`❌ ${error.file}:${error.line} - ${error.message}`);
    }
    if (errors.length > 10) {
      lines.push(`... and ${errors.length - 10} more errors`);
    }
    lines.push('');
  }
  
  if (warnings.length > 0) {
    lines.push('**Warnings:**');
    for (const warning of warnings.slice(0, 5)) {
      lines.push(`⚠️ ${warning.file}:${warning.line} - ${warning.message}`);
    }
    if (warnings.length > 5) {
      lines.push(`... and ${warnings.length - 5} more warnings`);
    }
  }
  
  return lines.join('\n');
}
