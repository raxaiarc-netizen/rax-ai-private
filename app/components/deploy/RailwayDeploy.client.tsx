import { toast } from 'react-toastify';
import { workbenchStore } from '~/lib/stores/workbench';
import { webcontainer } from '~/lib/webcontainer';
import { path } from '~/utils/path';
import { useState } from 'react';

export function useRailwayDeploy() {
  const [isDeploying, setIsDeploying] = useState(false);

  const handleRailwayDeploy = async () => {
    try {
      setIsDeploying(true);

      const artifact = workbenchStore.firstArtifact;

      if (!artifact) {
        throw new Error('No active project found');
      }

      // Get all project files
      const container = await webcontainer;

      // Get all files recursively
      async function getAllFiles(dirPath: string, basePath: string = ''): Promise<Record<string, string>> {
        const files: Record<string, string> = {};
        const entries = await container.fs.readdir(dirPath, { withFileTypes: true });

        for (const entry of entries) {
          const fullPath = path.join(dirPath, entry.name);
          const relativePath = basePath ? `${basePath}/${entry.name}` : entry.name;

          // Skip node_modules, .git directories and other common excludes
          if (
            entry.isDirectory() &&
            (entry.name === 'node_modules' ||
              entry.name === '.git' ||
              entry.name === '.cache' ||
              entry.name === '.next' ||
              entry.name === '.railway')
          ) {
            continue;
          }

          if (entry.isFile()) {
            // Skip binary files, large files and other common excludes
            // But KEEP lock files (package-lock.json, yarn.lock) - they speed up builds!
            if (
              entry.name.endsWith('.DS_Store') || 
              entry.name.endsWith('.log') || 
              (entry.name.startsWith('.env') && entry.name !== '.env.example')
            ) {
              continue;
            }

            try {
              const content = await container.fs.readFile(fullPath, 'utf-8');
              files[relativePath] = content;
            } catch (error) {
              console.warn(`Could not read file ${fullPath}:`, error);
              continue;
            }
          } else if (entry.isDirectory()) {
            const subFiles = await getAllFiles(fullPath, relativePath);
            Object.assign(files, subFiles);
          }
        }

        return files;
      }

      const fileContents = await getAllFiles('/');

      return {
        success: true,
        files: fileContents,
        projectName: artifact.title || 'rax-project',
      };
    } catch (err) {
      console.error('Railway deploy error:', err);
      toast.error(err instanceof Error ? err.message : 'Railway deployment preparation failed');

      return false;
    } finally {
      setIsDeploying(false);
    }
  };

  return {
    isDeploying,
    handleRailwayDeploy,
  };
}
