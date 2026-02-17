/**
 * API endpoint to load project file content from S3
 * Migrated from R2 to S3
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ProjectService } from '~/lib/db/ProjectService';
import { S3StorageClient } from '~/lib/storage/s3-client';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { projectId } = params;
    if (!projectId) {
      return json({ error: 'Project ID is required' }, { status: 400 });
    }

    // Verify project ownership
    const projectService = new ProjectService(supabase);
    const project = await projectService.getProjectById(projectId, user.id);

    if (!project) {
      return json(
        { error: 'Project not found or access denied' },
        { status: 404, headers: Object.fromEntries(headers) },
      );
    }

    // Initialize S3 client
    const s3Client = new S3StorageClient({
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      region: env.AWS_REGION,
      bucket: env.S3_PROJECT_FILES_BUCKET,
    });

    // Get all file metadata
    const fileMetadata = await projectService.getProjectFiles(projectId, user.id);

    // Load file contents from S3
    const filesWithContent = await Promise.all(
      fileMetadata.map(async (file) => {
        try {
          const content = await s3Client.get(file.storage_key, !file.is_binary);

          if (!content) {
            console.warn(`File not found in S3: ${file.storage_key}`);
            return null;
          }

          return {
            path: file.file_path,
            content: file.is_binary ? (content as Buffer).toString('base64') : content,
            mimeType: file.mime_type,
            isBinary: file.is_binary,
            size: file.size_bytes,
            hash: file.file_hash,
            updatedAt: file.updated_at,
          };
        } catch (error) {
          console.error(`Error loading file ${file.file_path}:`, error);
          return null;
        }
      }),
    );

    // Filter out null entries (failed loads)
    const files = filesWithContent.filter((f) => f !== null);

    return json(
      {
      projectId,
      files,
      totalSize: fileMetadata.reduce((sum, f) => sum + f.size_bytes, 0),
      fileCount: files.length,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Load project files error:', error);
    return json({ error: error.message || 'Failed to load project files' }, { status: 500 });
  }
}
