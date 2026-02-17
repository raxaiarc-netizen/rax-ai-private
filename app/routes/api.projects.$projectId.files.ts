/**
 * API endpoint to manage project files with AWS S3
 * Migrated from R2 to S3
 */
import { type ActionFunctionArgs, type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ProjectService } from '~/lib/db/ProjectService';
import { S3StorageClient, getMimeType, calculateFileHash } from '~/lib/storage/s3-client';

/**
 * GET - Load project files from S3
 */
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

    // Get project files from database
    const files = await projectService.getProjectFiles(projectId, user.id);

    return json(
      {
        files,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Load project files error:', error);
    return json({ error: error.message || 'Failed to load project files' }, { status: 500 });
  }
}

/**
 * POST/DELETE - Save or delete project files
 */
export async function action({ request, context, params }: ActionFunctionArgs) {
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

    // Handle POST (save file)
    if (request.method === 'POST') {
      const {
        filePath,
        content,
        mimeType,
        isBinary,
      } = await request.json<{
        filePath: string;
        content: string;
        mimeType?: string;
        isBinary?: boolean;
      }>();

      if (!filePath || content === undefined) {
        return json({ error: 'File path and content are required' }, { status: 400 });
      }

      // Validate file path (prevent path traversal)
      if (filePath.includes('..')) {
        return json({ error: 'Invalid file path' }, { status: 400 });
      }

      // Generate S3 key
      const s3Key = S3StorageClient.generateProjectFileKey(user.id, projectId, filePath);

      // Calculate file size and hash
      const contentBuffer = isBinary ? Buffer.from(content, 'base64') : Buffer.from(content, 'utf-8');
      const sizeBytes = contentBuffer.length;
      const fileHash = await calculateFileHash(contentBuffer);

      // Determine MIME type
      const determinedMimeType = mimeType || getMimeType(filePath);

      // Upload to S3
      await s3Client.put(s3Key, contentBuffer, {
        contentType: determinedMimeType,
        metadata: {
          projectId,
          userId: user.id,
          filePath,
          uploadedAt: new Date().toISOString(),
        },
      });

      // Save file metadata to database
      const file = await projectService.upsertProjectFile({
        projectId,
        userId: user.id,
        filePath,
        storageKey: s3Key,
        sizeBytes,
        mimeType: determinedMimeType,
        fileHash,
        isBinary: isBinary || false,
      });

      console.log(`✅ Saved file to S3: ${filePath} (${sizeBytes} bytes)`);

      return json(
        {
          success: true,
          file,
        },
        { headers: Object.fromEntries(headers) },
      );
    }

    // Handle DELETE (delete file)
    if (request.method === 'DELETE') {
      const { filePath } = await request.json<{ filePath: string }>();

      if (!filePath) {
        return json({ error: 'File path is required' }, { status: 400 });
      }

      // Get file from database
      const files = await projectService.getProjectFiles(projectId, user.id);
      const file = files.find((f) => f.file_path === filePath);

      if (!file) {
        return json(
          { error: 'File not found' },
          { status: 404, headers: Object.fromEntries(headers) },
        );
      }

      // Delete from S3
      await s3Client.delete(file.storage_key);

      // Delete from database
      await projectService.deleteProjectFile(file.id, user.id);

      console.log(`✅ Deleted file from S3: ${filePath}`);

      return json(
        {
          success: true,
        },
        { headers: Object.fromEntries(headers) },
      );
    }

    return json({ error: 'Method not allowed' }, { status: 405 });
  } catch (error: any) {
    console.error('Project files action error:', error);
    return json({ error: error.message || 'Failed to perform action' }, { status: 500 });
  }
}
