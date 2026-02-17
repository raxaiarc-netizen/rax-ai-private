/**
 * Security Risk Detection
 * Analyzes AI-generated code for potential security risks
 * Similar to Test-Rax's security scanner
 */

export type RiskLevel = 'info' | 'warning' | 'critical';

export interface SecurityRisk {
  type: RiskLevel;
  title: string;
  description: string;
  file?: string;
  line?: number;
  code?: string;
  recommendation?: string;
}

export interface SecurityScanResult {
  hasRisks: boolean;
  risks: SecurityRisk[];
  criticalCount: number;
  warningCount: number;
  infoCount: number;
}

/**
 * Scan code changes for security risks
 */
export function scanForSecurityRisks(changes: {
  files: Map<string, string>;
  sqlQueries?: string[];
  packages?: string[];
  envVars?: string[];
}): SecurityScanResult {
  const risks: SecurityRisk[] = [];
  
  // 1. Check SQL queries for destructive operations
  if (changes.sqlQueries) {
    risks.push(...scanSqlQueries(changes.sqlQueries));
  }
  
  // 2. Check files for dangerous patterns
  for (const [filePath, content] of changes.files.entries()) {
    risks.push(...scanFileContent(filePath, content));
  }
  
  // 3. Check packages for known vulnerabilities
  if (changes.packages) {
    risks.push(...scanPackages(changes.packages));
  }
  
  // 4. Check environment variables
  if (changes.envVars) {
    risks.push(...scanEnvVars(changes.envVars));
  }
  
  const criticalCount = risks.filter(r => r.type === 'critical').length;
  const warningCount = risks.filter(r => r.type === 'warning').length;
  const infoCount = risks.filter(r => r.type === 'info').length;
  
  return {
    hasRisks: risks.length > 0,
    risks,
    criticalCount,
    warningCount,
    infoCount,
  };
}

/**
 * Scan SQL queries for dangerous operations
 */
function scanSqlQueries(queries: string[]): SecurityRisk[] {
  const risks: SecurityRisk[] = [];
  
  for (const query of queries) {
    const upperQuery = query.toUpperCase();
    
    // Check for DROP TABLE
    if (upperQuery.includes('DROP TABLE') || upperQuery.includes('DROP DATABASE')) {
      risks.push({
        type: 'critical',
        title: 'Destructive SQL Operation',
        description: 'This query will permanently delete data',
        code: query,
        recommendation: 'Consider using soft deletes or backing up data first',
      });
    }
    
    // Check for TRUNCATE
    if (upperQuery.includes('TRUNCATE')) {
      risks.push({
        type: 'critical',
        title: 'Data Truncation',
        description: 'This will delete all data from the table',
        code: query,
        recommendation: 'Ensure you have a backup before proceeding',
      });
    }
    
    // Check for DELETE without WHERE
    if (upperQuery.includes('DELETE FROM') && !upperQuery.includes('WHERE')) {
      risks.push({
        type: 'warning',
        title: 'Unfiltered DELETE',
        description: 'Deleting all rows without a WHERE clause',
        code: query,
        recommendation: 'Add a WHERE clause to filter which rows to delete',
      });
    }
    
    // Check for UPDATE without WHERE
    if (upperQuery.includes('UPDATE') && upperQuery.includes('SET') && !upperQuery.includes('WHERE')) {
      risks.push({
        type: 'warning',
        title: 'Unfiltered UPDATE',
        description: 'Updating all rows without a WHERE clause',
        code: query,
        recommendation: 'Add a WHERE clause to filter which rows to update',
      });
    }
    
    // Check for SQL injection patterns
    if (query.match(/['"].*\$\{.*\}.*['"]/)) {
      risks.push({
        type: 'critical',
        title: 'Potential SQL Injection',
        description: 'Direct string interpolation in SQL query',
        code: query,
        recommendation: 'Use parameterized queries or prepared statements',
      });
    }
  }
  
  return risks;
}

/**
 * Scan file content for security issues
 */
function scanFileContent(filePath: string, content: string): SecurityRisk[] {
  const risks: SecurityRisk[] = [];
  const lines = content.split('\n');
  
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    
    // Check for hardcoded credentials
    if (
      /password\s*=\s*['"][^'"]+['"]/i.test(line) ||
      /api[_-]?key\s*=\s*['"][^'"]+['"]/i.test(line) ||
      /secret\s*=\s*['"][^'"]+['"]/i.test(line)
    ) {
      risks.push({
        type: 'critical',
        title: 'Hardcoded Credentials',
        description: 'Credentials should not be hardcoded in source files',
        file: filePath,
        line: lineNumber,
        code: line.trim(),
        recommendation: 'Use environment variables instead',
      });
    }
    
    // Check for eval()
    if (/eval\s*\(/.test(line) && !line.trim().startsWith('//')) {
      risks.push({
        type: 'critical',
        title: 'Use of eval()',
        description: 'eval() can execute arbitrary code and is dangerous',
        file: filePath,
        line: lineNumber,
        code: line.trim(),
        recommendation: 'Avoid eval() or use safer alternatives',
      });
    }
    
    // Check for dangerouslySetInnerHTML
    if (/dangerouslySetInnerHTML/.test(line)) {
      risks.push({
        type: 'warning',
        title: 'XSS Risk',
        description: 'dangerouslySetInnerHTML can lead to XSS attacks',
        file: filePath,
        line: lineNumber,
        code: line.trim(),
        recommendation: 'Sanitize HTML content before rendering',
      });
    }
    
    // Check for process.env without checking existence
    if (/process\.env\.\w+(?!\?)/.test(line) && !line.includes('||') && !line.includes('??')) {
      risks.push({
        type: 'info',
        title: 'Missing Environment Variable Check',
        description: 'Environment variable accessed without checking if it exists',
        file: filePath,
        line: lineNumber,
        code: line.trim(),
        recommendation: 'Add fallback or check if variable exists',
      });
    }
    
    // Check for exec/spawn with user input
    if (/(exec|spawn)\s*\(/.test(line) && /\$\{/.test(line)) {
      risks.push({
        type: 'critical',
        title: 'Command Injection Risk',
        description: 'Executing commands with user input can be dangerous',
        file: filePath,
        line: lineNumber,
        code: line.trim(),
        recommendation: 'Validate and sanitize user input before executing commands',
      });
    }
    
    // Check for localStorage with sensitive data
    if (/localStorage\.setItem.*(?:token|password|secret|key)/i.test(line)) {
      risks.push({
        type: 'warning',
        title: 'Sensitive Data in localStorage',
        description: 'Storing sensitive data in localStorage is not secure',
        file: filePath,
        line: lineNumber,
        code: line.trim(),
        recommendation: 'Use httpOnly cookies or secure session storage',
      });
    }
  });
  
  return risks;
}

/**
 * Scan packages for known issues
 */
function scanPackages(packages: string[]): SecurityRisk[] {
  const risks: SecurityRisk[] = [];
  
  const deprecatedPackages = new Set([
    'request',
    'node-uuid',
    'babel-preset-es2015',
    'gulp-util',
  ]);
  
  for (const pkg of packages) {
    const pkgName = pkg.split('@')[0];
    
    if (deprecatedPackages.has(pkgName)) {
      risks.push({
        type: 'warning',
        title: 'Deprecated Package',
        description: `Package "${pkgName}" is deprecated`,
        recommendation: 'Use a maintained alternative',
      });
    }
    
    // Check for obviously malicious package names
    if (
      pkgName.includes('test-package') ||
      pkgName.includes('malware') ||
      pkgName.match(/^[a-z]{1,2}$/) // Very short names are suspicious
    ) {
      risks.push({
        type: 'warning',
        title: 'Suspicious Package Name',
        description: `Package "${pkgName}" has a suspicious name`,
        recommendation: 'Verify this is the correct package before installing',
      });
    }
  }
  
  return risks;
}

/**
 * Scan environment variables for issues
 */
function scanEnvVars(envVars: string[]): SecurityRisk[] {
  const risks: SecurityRisk[] = [];
  
  for (const envVar of envVars) {
    // Check if sensitive env vars are being logged
    if (envVar.toLowerCase().includes('password') || envVar.toLowerCase().includes('secret')) {
      risks.push({
        type: 'warning',
        title: 'Sensitive Environment Variable',
        description: `Environment variable "${envVar}" may contain sensitive data`,
        recommendation: 'Ensure this variable is not logged or exposed',
      });
    }
  }
  
  return risks;
}

/**
 * Format risks for display
 */
export function formatSecurityRisks(result: SecurityScanResult): string {
  if (!result.hasRisks) {
    return '✅ No security risks detected';
  }
  
  const lines: string[] = [
    '⚠️ Security Risks Detected:',
    '',
  ];
  
  if (result.criticalCount > 0) {
    lines.push(`🔴 Critical: ${result.criticalCount}`);
  }
  if (result.warningCount > 0) {
    lines.push(`🟡 Warnings: ${result.warningCount}`);
  }
  if (result.infoCount > 0) {
    lines.push(`ℹ️ Info: ${result.infoCount}`);
  }
  
  lines.push('');
  
  for (const risk of result.risks) {
    const icon = risk.type === 'critical' ? '🔴' : risk.type === 'warning' ? '🟡' : 'ℹ️';
    lines.push(`${icon} ${risk.title}`);
    lines.push(`   ${risk.description}`);
    
    if (risk.file) {
      lines.push(`   File: ${risk.file}:${risk.line || ''}`);
    }
    
    if (risk.code) {
      lines.push(`   Code: ${risk.code}`);
    }
    
    if (risk.recommendation) {
      lines.push(`   💡 ${risk.recommendation}`);
    }
    
    lines.push('');
  }
  
  return lines.join('\n');
}
