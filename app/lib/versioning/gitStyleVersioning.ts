/**
 * Git-Style Versioning System
 * Replaces binary snapshots with efficient diff-based versioning
 * Similar to Test-Rax's git commit approach
 */

import { diffLines, type Change } from 'diff';
import { nanoid } from 'nanoid';

export interface FileVersion {
  id: string;
  chatId: string;
  messageId: string;
  filePath: string;
  diff: string; // Unified diff format
  timestamp: number;
  commitMessage?: string;
  previousVersionId?: string;
}

export interface FileCommit {
  id: string;
  chatId: string;
  messageId: string;
  timestamp: number;
  message: string;
  files: {
    path: string;
    diff: string;
    changeType: 'added' | 'modified' | 'deleted';
  }[];
  parentCommitId?: string;
}

export interface VersionedFile {
  path: string;
  content: string;
  versions: FileVersion[];
  currentVersionId: string;
}

/**
 * Create a diff between two versions of a file
 */
export function createFileDiff(
  oldContent: string,
  newContent: string,
  filePath: string
): string {
  const changes = diffLines(oldContent, newContent);
  return formatDiffAsUnified(changes, filePath);
}

/**
 * Apply a diff to get new content
 */
export function applyDiff(originalContent: string, diff: string): string {
  const lines = originalContent.split('\n');
  const diffLines = diff.split('\n');
  
  let currentLine = 0;
  const result: string[] = [];
  
  for (const diffLine of diffLines) {
    if (diffLine.startsWith('@@')) {
      // Parse hunk header: @@ -old_start,old_count +new_start,new_count @@
      const match = diffLine.match(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (match) {
        const oldStart = parseInt(match[1]);
        currentLine = oldStart - 1;
      }
    } else if (diffLine.startsWith('-')) {
      // Line removed - skip it
      currentLine++;
    } else if (diffLine.startsWith('+')) {
      // Line added
      result.push(diffLine.substring(1));
    } else if (diffLine.startsWith(' ')) {
      // Context line (unchanged)
      if (currentLine < lines.length) {
        result.push(lines[currentLine]);
        currentLine++;
      }
    }
  }
  
  return result.join('\n');
}

/**
 * Format changes as unified diff
 */
function formatDiffAsUnified(changes: Change[], filePath: string): string {
  const lines: string[] = [
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
  ];
  
  let oldLine = 1;
  let newLine = 1;
  let currentHunk: string[] = [];
  let hunkOldStart = 1;
  let hunkNewStart = 1;
  let hunkOldLines = 0;
  let hunkNewLines = 0;
  
  const flushHunk = () => {
    if (currentHunk.length > 0) {
      lines.push(
        `@@ -${hunkOldStart},${hunkOldLines} +${hunkNewStart},${hunkNewLines} @@`
      );
      lines.push(...currentHunk);
      currentHunk = [];
      hunkOldLines = 0;
      hunkNewLines = 0;
    }
  };
  
  for (const change of changes) {
    const value = change.value.replace(/\n$/, '');
    const changeLines = value.split('\n');
    
    if (change.added) {
      if (currentHunk.length === 0) {
        hunkOldStart = oldLine;
        hunkNewStart = newLine;
      }
      for (const line of changeLines) {
        currentHunk.push(`+${line}`);
        hunkNewLines++;
      }
      newLine += changeLines.length;
    } else if (change.removed) {
      if (currentHunk.length === 0) {
        hunkOldStart = oldLine;
        hunkNewStart = newLine;
      }
      for (const line of changeLines) {
        currentHunk.push(`-${line}`);
        hunkOldLines++;
      }
      oldLine += changeLines.length;
    } else {
      // Context lines
      if (currentHunk.length > 0) {
        // Continue current hunk
        for (const line of changeLines) {
          currentHunk.push(` ${line}`);
          hunkOldLines++;
          hunkNewLines++;
        }
      }
      oldLine += changeLines.length;
      newLine += changeLines.length;
      
      // Flush hunk if we have enough context
      if (currentHunk.length > 0 && changeLines.length >= 3) {
        flushHunk();
      }
    }
  }
  
  flushHunk();
  
  return lines.join('\n');
}

/**
 * Create a commit with multiple file changes
 */
export function createCommit(params: {
  chatId: string;
  messageId: string;
  files: Map<string, { oldContent: string; newContent: string }>;
  commitMessage: string;
  parentCommitId?: string;
}): FileCommit {
  const { chatId, messageId, files, commitMessage, parentCommitId } = params;
  
  const fileChanges = Array.from(files.entries()).map(([path, { oldContent, newContent }]) => {
    let changeType: 'added' | 'modified' | 'deleted';
    
    if (!oldContent && newContent) {
      changeType = 'added';
    } else if (oldContent && !newContent) {
      changeType = 'deleted';
    } else {
      changeType = 'modified';
    }
    
    const diff = createFileDiff(oldContent || '', newContent || '', path);
    
    return {
      path,
      diff,
      changeType,
    };
  });
  
  return {
    id: nanoid(),
    chatId,
    messageId,
    timestamp: Date.now(),
    message: commitMessage,
    files: fileChanges,
    parentCommitId,
  };
}

/**
 * Get file content at a specific commit
 */
export function getFileAtCommit(
  commits: FileCommit[],
  filePath: string,
  commitId: string
): string | null {
  // Sort commits chronologically
  const sortedCommits = commits.sort((a, b) => a.timestamp - b.timestamp);
  
  let content = '';
  
  for (const commit of sortedCommits) {
    const fileChange = commit.files.find(f => f.path === filePath);
    
    if (fileChange) {
      if (fileChange.changeType === 'added') {
        content = applyDiff('', fileChange.diff);
      } else if (fileChange.changeType === 'modified') {
        content = applyDiff(content, fileChange.diff);
      } else if (fileChange.changeType === 'deleted') {
        content = '';
      }
    }
    
    if (commit.id === commitId) {
      break;
    }
  }
  
  return content || null;
}

/**
 * Get commit history for a file
 */
export function getFileHistory(commits: FileCommit[], filePath: string): FileCommit[] {
  return commits
    .filter(commit => commit.files.some(f => f.path === filePath))
    .sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Calculate storage savings compared to full snapshots
 */
export function calculateStorageSavings(commits: FileCommit[]): {
  diffSize: number;
  snapshotSize: number;
  savings: number;
  savingsPercent: number;
} {
  // Calculate diff size
  const diffSize = commits.reduce((total, commit) => {
    return total + commit.files.reduce((sum, file) => sum + file.diff.length, 0);
  }, 0);
  
  // Estimate snapshot size (if we stored full content each time)
  // This is a rough estimate
  const snapshotSize = commits.length * 100000; // Assume 100KB per snapshot
  
  const savings = snapshotSize - diffSize;
  const savingsPercent = (savings / snapshotSize) * 100;
  
  return {
    diffSize,
    snapshotSize,
    savings: Math.max(0, savings),
    savingsPercent: Math.max(0, savingsPercent),
  };
}

/**
 * Compact commits by squashing consecutive commits
 */
export function squashCommits(commits: FileCommit[]): FileCommit {
  if (commits.length === 0) {
    throw new Error('Cannot squash empty commit list');
  }
  
  if (commits.length === 1) {
    return commits[0];
  }
  
  // Sort chronologically
  const sorted = commits.sort((a, b) => a.timestamp - b.timestamp);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  
  // Combine all file changes
  const allFiles = new Map<string, { path: string; diff: string; changeType: 'added' | 'modified' | 'deleted' }>();
  
  for (const commit of sorted) {
    for (const file of commit.files) {
      allFiles.set(file.path, file);
    }
  }
  
  return {
    id: nanoid(),
    chatId: first.chatId,
    messageId: last.messageId,
    timestamp: last.timestamp,
    message: `Squashed ${commits.length} commits`,
    files: Array.from(allFiles.values()),
    parentCommitId: first.parentCommitId,
  };
}
