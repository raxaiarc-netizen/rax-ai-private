/**
 * LZ4 Compression Utilities for Rax
 * Adapted from Chef's compression system
 * 
 * Reduces message storage size by ~70% using LZ4 compression
 * 
 * ⚠️ CLIENT-SIDE ONLY - Uses lz4js for browser compatibility
 */
import { compress as lz4Compress, decompress as lz4Decompress } from 'lz4js';

/**
 * Compress data using LZ4 algorithm (browser-only)
 * Prepends uncompressed size for proper decompression
 * @param data - Uint8Array to compress
 * @returns Compressed Uint8Array with size header
 */
export function compressWithLz4(data: Uint8Array): Uint8Array {
  if (typeof window === 'undefined') {
    throw new Error('compressWithLz4 can only be used in browser environments');
  }
  
  try {
    const compressed = lz4Compress(data);
    
    // Prepend uncompressed size (4 bytes, little-endian)
    const result = new Uint8Array(4 + compressed.length);
    const view = new DataView(result.buffer);
    view.setUint32(0, data.length, true); // true = little-endian
    result.set(compressed, 4);
    return result;
  } catch (error) {
    console.error('[LZ4] Compression failed:', error);
    throw new Error(`Failed to compress data: ${error}`);
  }
}

/**
 * Decompress LZ4 compressed data (browser-only)
 * Extracts uncompressed size from header
 * @param compressedData - Compressed Uint8Array with size header
 * @returns Decompressed Uint8Array
 */
export function decompressWithLz4(compressedData: Uint8Array): Uint8Array {
  if (typeof window === 'undefined') {
    throw new Error('decompressWithLz4 can only be used in browser environments');
  }
  
  try {
    // Extract uncompressed size from first 4 bytes
    const view = new DataView(compressedData.buffer, compressedData.byteOffset);
    const uncompressedSize = view.getUint32(0, true); // true = little-endian
    
    // Decompress the data (skip first 4 bytes)
    const compressed = compressedData.slice(4);
    const decompressed = lz4Decompress(compressed, uncompressedSize);
    return decompressed;
  } catch (error) {
    console.error('[LZ4] Decompression failed:', error);
    throw new Error(`Failed to decompress data: ${error}`);
  }
}

/**
 * Compress messages to Uint8Array using LZ4
 * @param messages - Array of AI messages
 * @returns Compressed Uint8Array ready for upload
 */
export function compressMessages(messages: any[]): Uint8Array {
  const json = JSON.stringify(messages);
  const encoder = new TextEncoder();
  const uint8Array = encoder.encode(json);
  return compressWithLz4(uint8Array);
}

/**
 * Decompress and parse messages from Uint8Array
 * @param compressedData - Compressed Uint8Array
 * @returns Parsed message array
 */
export function decompressMessages(compressedData: Uint8Array): any[] {
  const decompressed = decompressWithLz4(compressedData);
  const decoder = new TextDecoder();
  const json = decoder.decode(decompressed);
  return JSON.parse(json);
}
