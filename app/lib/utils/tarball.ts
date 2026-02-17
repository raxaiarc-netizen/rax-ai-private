/**
 * Tarball Utility
 * Creates gzipped tar archives from file collections for Railway deployment
 */

import { gzipSync } from 'fflate';

interface TarHeader {
  name: string;
  mode: string;
  uid: string;
  gid: string;
  size: string;
  mtime: string;
  checksum: string;
  typeflag: string;
  linkname: string;
  magic: string;
  version: string;
  uname: string;
  gname: string;
  devmajor: string;
  devminor: string;
  prefix: string;
}

const BLOCK_SIZE = 512;

/**
 * Calculate tar checksum for header
 */
function calculateChecksum(header: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < BLOCK_SIZE; i++) {
    // Checksum field (offset 148-155) should be treated as spaces
    if (i >= 148 && i < 156) {
      sum += 32; // ASCII space
    } else {
      sum += header[i];
    }
  }
  return sum;
}

/**
 * Write string to buffer at offset with optional padding
 */
function writeString(
  buffer: Uint8Array,
  str: string,
  offset: number,
  length: number,
  padding: number = 0,
): void {
  const strBytes = new TextEncoder().encode(str);
  for (let i = 0; i < length; i++) {
    if (i < strBytes.length) {
      buffer[offset + i] = strBytes[i];
    } else {
      buffer[offset + i] = padding;
    }
  }
}

/**
 * Write octal number to buffer
 */
function writeOctal(buffer: Uint8Array, num: number, offset: number, length: number): void {
  const octalStr = num.toString(8).padStart(length - 1, '0');
  writeString(buffer, octalStr, offset, length - 1);
  buffer[offset + length - 1] = 0; // Null terminator
}

/**
 * Create tar header for a file
 */
function createTarHeader(name: string, size: number, isDirectory: boolean = false): Uint8Array {
  const header = new Uint8Array(BLOCK_SIZE);
  header.fill(0);

  // File name (0-99)
  writeString(header, name, 0, 100);

  // File mode (100-107) - 0644 for files, 0755 for directories
  const mode = isDirectory ? 0o755 : 0o644;
  writeOctal(header, mode, 100, 8);

  // UID (108-115) - 0
  writeOctal(header, 0, 108, 8);

  // GID (116-123) - 0
  writeOctal(header, 0, 116, 8);

  // File size (124-135)
  writeOctal(header, size, 124, 12);

  // Modification time (136-147) - current time
  const mtime = Math.floor(Date.now() / 1000);
  writeOctal(header, mtime, 136, 12);

  // Checksum (148-155) - placeholder
  writeString(header, '        ', 148, 8);

  // Type flag (156) - '0' for file, '5' for directory
  header[156] = isDirectory ? 53 : 48; // '5' or '0'

  // Link name (157-256) - empty
  // Magic (257-262) - "ustar"
  writeString(header, 'ustar', 257, 6);

  // Version (263-264) - "00"
  writeString(header, '00', 263, 2);

  // Calculate and write checksum
  const checksum = calculateChecksum(header);
  writeOctal(header, checksum, 148, 7);
  header[155] = 32; // Space after checksum

  return header;
}

/**
 * Pad data to block size
 */
function padToBlockSize(data: Uint8Array): Uint8Array {
  const remainder = data.length % BLOCK_SIZE;
  if (remainder === 0) {
    return data;
  }

  const padding = BLOCK_SIZE - remainder;
  const padded = new Uint8Array(data.length + padding);
  padded.set(data);
  return padded;
}

/**
 * Files to exclude from tarball
 */
const EXCLUDE_PATTERNS = [
  /^\.git(\/|$)/,
  /^node_modules(\/|$)/,
  /^\.env$/,
  /^\.env\./,
  /^\.DS_Store$/,
  /^\.cache(\/|$)/,
  /^dist(\/|$)/,
  /^build(\/|$)/,
  /^\.next(\/|$)/,
  /^\.turbo(\/|$)/,
  /^coverage(\/|$)/,
  /^\.vscode(\/|$)/,
  /^\.idea(\/|$)/,
];

/**
 * Check if file should be excluded
 */
function shouldExclude(path: string): boolean {
  return EXCLUDE_PATTERNS.some((pattern) => pattern.test(path));
}

/**
 * Create gzipped tarball from files
 * 
 * @param files - Record of file paths to file contents (text or binary)
 * @returns Gzipped tarball as Uint8Array
 * 
 * @example
 * ```ts
 * const files = {
 *   'index.html': '<html>...</html>',
 *   'package.json': '{"name": "my-app"}',
 * };
 * const tarball = await createTarballFromFiles(files);
 * ```
 */
export async function createTarballFromFiles(
  files: Record<string, string | Uint8Array>,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];

  // Sort files for consistent ordering
  const sortedPaths = Object.keys(files).sort();

  // Filter out excluded files
  const includedPaths = sortedPaths.filter((path) => !shouldExclude(path));

  if (includedPaths.length === 0) {
    throw new Error('No files to archive after filtering');
  }

  // Process each file
  for (const path of includedPaths) {
    const content = files[path];
    
    // Convert content to Uint8Array
    let fileData: Uint8Array;
    if (typeof content === 'string') {
      fileData = new TextEncoder().encode(content);
    } else {
      fileData = content;
    }

    // Create and add header
    const header = createTarHeader(path, fileData.length, false);
    chunks.push(header);

    // Add file data (padded to block size)
    const paddedData = padToBlockSize(fileData);
    chunks.push(paddedData);
  }

  // Add two zero blocks at the end (tar EOF marker)
  const zeroBlock = new Uint8Array(BLOCK_SIZE);
  chunks.push(zeroBlock);
  chunks.push(zeroBlock);

  // Concatenate all chunks
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const tarData = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    tarData.set(chunk, offset);
    offset += chunk.length;
  }

  // Gzip the tar data
  const gzipped = gzipSync(tarData, { level: 6 });

  return gzipped;
}

/**
 * Get tarball size estimate
 */
export function estimateTarballSize(files: Record<string, string | Uint8Array>): number {
  let totalSize = 0;

  const includedPaths = Object.keys(files).filter((path) => !shouldExclude(path));

  for (const path of includedPaths) {
    const content = files[path];
    const contentSize = typeof content === 'string' 
      ? new TextEncoder().encode(content).length 
      : content.length;
    
    // Header + content + padding
    const paddedSize = Math.ceil(contentSize / BLOCK_SIZE) * BLOCK_SIZE;
    totalSize += BLOCK_SIZE + paddedSize;
  }

  // Add EOF marker (2 blocks)
  totalSize += BLOCK_SIZE * 2;

  // Gzip compression typically achieves 60-80% reduction for text files
  // Use 70% as conservative estimate
  const estimatedCompressed = Math.ceil(totalSize * 0.7);

  return estimatedCompressed;
}

/**
 * Railway's upload limit is 40MB
 */
export const RAILWAY_MAX_UPLOAD_SIZE = 40 * 1024 * 1024; // 40MB in bytes

/**
 * Check if tarball size exceeds Railway's limit
 */
export function exceedsRailwayLimit(files: Record<string, string | Uint8Array>): {
  exceeds: boolean;
  estimatedSize: number;
  maxSize: number;
} {
  const estimatedSize = estimateTarballSize(files);
  
  return {
    exceeds: estimatedSize > RAILWAY_MAX_UPLOAD_SIZE,
    estimatedSize,
    maxSize: RAILWAY_MAX_UPLOAD_SIZE,
  };
}
