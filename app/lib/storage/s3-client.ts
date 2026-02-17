/**
 * AWS S3 Client Wrapper
 * Handles file storage operations with AWS S3
 */
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface S3UploadOptions {
  metadata?: Record<string, string>;
  contentType?: string;
}

export interface S3FileMetadata {
  key: string;
  size: number;
  lastModified: Date;
  etag: string;
}

export class S3StorageClient {
  private client: S3Client;
  private bucket: string;

  constructor(config: {
    accessKeyId: string;
    secretAccessKey: string;
    region: string;
    bucket: string;
  }) {
    this.client = new S3Client({
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    this.bucket = config.bucket;
  }

  /**
   * Upload a file to S3
   */
  async put(key: string, content: string | Buffer | Uint8Array, options?: S3UploadOptions): Promise<void> {
    try {
      let body: Buffer;

      if (typeof content === 'string') {
        body = Buffer.from(content, 'utf-8');
      } else if (content instanceof Uint8Array) {
        body = Buffer.from(content);
      } else {
        body = content;
      }

      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: options?.contentType || 'application/octet-stream',
        Metadata: options?.metadata,
      });

      await this.client.send(command);
      console.log(`[S3] Uploaded: ${key} to ${this.bucket}`);
    } catch (error) {
      console.error(`[S3] Upload failed for ${key}:`, error);
      throw new Error(`Failed to upload file to S3: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Download a file from S3
   */
  async get(key: string, asText: boolean = true): Promise<string | Buffer | null> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

      const response = await this.client.send(command);

      if (!response.Body) {
        return null;
      }

      // Convert stream to buffer
      const chunks: Uint8Array[] = [];
      for await (const chunk of response.Body as any) {
        chunks.push(chunk);
      }
      const buffer = Buffer.concat(chunks);

      if (asText) {
        return buffer.toString('utf-8');
      }

      return buffer;
    } catch (error: any) {
      if (error.name === 'NoSuchKey') {
        console.log(`[S3] File not found: ${key}`);
        return null;
      }
      console.error(`[S3] Download failed for ${key}:`, error);
      throw new Error(`Failed to download file from S3: ${error.message}`);
    }
  }

  /**
   * Delete a file from S3
   */
  async delete(key: string): Promise<boolean> {
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

      await this.client.send(command);
      console.log(`[S3] Deleted: ${key}`);
      return true;
    } catch (error) {
      console.error(`[S3] Delete failed for ${key}:`, error);
      return false;
    }
  }

  /**
   * List files in S3 with a prefix
   */
  async list(prefix: string): Promise<S3FileMetadata[]> {
    try {
      const command = new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
      });

      const response = await this.client.send(command);

      if (!response.Contents) {
        return [];
      }

      return response.Contents.map((item) => ({
        key: item.Key!,
        size: item.Size || 0,
        lastModified: item.LastModified || new Date(),
        etag: item.ETag || '',
      }));
    } catch (error) {
      console.error(`[S3] List failed for prefix ${prefix}:`, error);
      return [];
    }
  }

  /**
   * Generate a presigned URL for temporary access
   */
  async getSignedUrl(key: string, expiresIn: number = 3600): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

      const url = await getSignedUrl(this.client, command, { expiresIn });
      return url;
    } catch (error) {
      console.error(`[S3] Failed to generate signed URL for ${key}:`, error);
      throw new Error(`Failed to generate signed URL: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Check if a file exists
   */
  async exists(key: string): Promise<boolean> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

      await this.client.send(command);
      return true;
    } catch (error: any) {
      if (error.name === 'NoSuchKey') {
        return false;
      }
      throw error;
    }
  }

  /**
   * Generate S3 key for project files
   */
  static generateProjectFileKey(userId: string, projectId: string, filePath: string): string {
    return `projects/${userId}/${projectId}/${filePath}`;
  }

  /**
   * Generate S3 key for user files
   */
  static generateUserFileKey(userId: string, fileName: string): string {
    return `users/${userId}/${fileName}`;
  }
}

/**
 * Helper to get MIME type from file path
 */
export function getMimeType(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    // Text
    txt: 'text/plain',
    html: 'text/html',
    css: 'text/css',
    js: 'application/javascript',
    json: 'application/json',
    xml: 'application/xml',
    md: 'text/markdown',
    
    // Images
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    
    // Documents
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    
    // Archives
    zip: 'application/zip',
    tar: 'application/x-tar',
    gz: 'application/gzip',
  };

  return mimeTypes[ext || ''] || 'application/octet-stream';
}

/**
 * Calculate file hash (SHA-256)
 */
export async function calculateFileHash(content: Buffer): Promise<string> {
  const crypto = await import('crypto');
  const hash = crypto.createHash('sha256');
  hash.update(content);
  return hash.digest('hex');
}

