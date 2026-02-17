import { json } from '@remix-run/cloudflare';
import JSZip from 'jszip';

// Fetch a single file from a GitHub repository
async function fetchSingleFile(repo: string, filePath: string, githubToken?: string) {
  const baseUrl = 'https://api.github.com';

  // Get repository info to find default branch
  const repoResponse = await fetch(`${baseUrl}/repos/${repo}`, {
    headers: {
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'rax.ai-app',
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
    },
  });

  if (!repoResponse.ok) {
    throw new Error(`Repository not found: ${repo}`);
  }

  const repoData = (await repoResponse.json()) as any;
  const defaultBranch = repoData.default_branch;

  // Fetch the specific file
  const fileResponse = await fetch(
    `${baseUrl}/repos/${repo}/contents/${filePath}?ref=${defaultBranch}`,
    {
      headers: {
        Accept: 'application/vnd.github.v3+json',
        'User-Agent': 'rax.ai-app',
        ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
      },
    }
  );

  if (!fileResponse.ok) {
    throw new Error(`File not found: ${filePath}`);
  }

  const fileData = (await fileResponse.json()) as any;
  const content = atob(fileData.content.replace(/\s/g, ''));

  return {
    name: filePath.split('/').pop() || '',
    path: filePath,
    content,
  };
}

// GitHub Contents API method (works for both localhost and Cloudflare)
async function fetchRepoContentsCloudflare(repo: string, githubToken?: string) {
  const baseUrl = 'https://api.github.com';

  // Get repository info to find default branch
  const repoResponse = await fetch(`${baseUrl}/repos/${repo}`, {
    headers: {
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'rax.ai-app',
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
    },
  });

  if (!repoResponse.ok) {
    console.error(`GitHub API error for ${repo}: ${repoResponse.status} ${repoResponse.statusText}`);
    throw new Error(`Repository not found or inaccessible: ${repo} (Status: ${repoResponse.status})`);
  }

  const repoData = (await repoResponse.json()) as any;
  const defaultBranch = repoData.default_branch;

  // Get the tree recursively
  const treeResponse = await fetch(`${baseUrl}/repos/${repo}/git/trees/${defaultBranch}?recursive=1`, {
    headers: {
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'rax.ai-app',
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
    },
  });

  if (!treeResponse.ok) {
    throw new Error(`Failed to fetch repository tree: ${treeResponse.status}`);
  }

  const treeData = (await treeResponse.json()) as any;

  // Filter for files only (not directories) and limit size
  const files = treeData.tree.filter((item: any) => {
    if (item.type !== 'blob') {
      return false;
    }

    if (item.path.startsWith('.git/')) {
      return false;
    }

    // Allow lock files even if they're large
    const isLockFile =
      item.path.endsWith('package-lock.json') ||
      item.path.endsWith('yarn.lock') ||
      item.path.endsWith('pnpm-lock.yaml');

    // For non-lock files, limit size to 100KB
    if (!isLockFile && item.size >= 100000) {
      return false;
    }

    return true;
  });

  // Fetch file contents in batches to avoid overwhelming the API
  const batchSize = 10;
  const fileContents = [];

  for (let i = 0; i < files.length; i += batchSize) {
    const batch = files.slice(i, i + batchSize);
    const batchPromises = batch.map(async (file: any) => {
      try {
        const contentResponse = await fetch(`${baseUrl}/repos/${repo}/contents/${file.path}`, {
          headers: {
            Accept: 'application/vnd.github.v3+json',
            'User-Agent': 'rax.ai-app',
            ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
          },
        });

        if (!contentResponse.ok) {
          console.warn(`Failed to fetch ${file.path}: ${contentResponse.status}`);
          return null;
        }

        const contentData = (await contentResponse.json()) as any;
        const content = atob(contentData.content.replace(/\s/g, ''));

        return {
          name: file.path.split('/').pop() || '',
          path: file.path,
          content,
        };
      } catch (error) {
        console.warn(`Error fetching ${file.path}:`, error);
        return null;
      }
    });

    const batchResults = await Promise.all(batchPromises);
    fileContents.push(...batchResults.filter(Boolean));

    // Add a small delay between batches to be respectful to the API
    if (i + batchSize < files.length) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  return fileContents;
}

// Your existing method for non-Cloudflare environments
async function fetchRepoContentsZip(repo: string, githubToken?: string) {
  const baseUrl = 'https://api.github.com';

  // Get the latest release
  const releaseResponse = await fetch(`${baseUrl}/repos/${repo}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'rax.ai-app',
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
    },
  });

  if (!releaseResponse.ok) {
    throw new Error(`GitHub API error: ${releaseResponse.status} - ${releaseResponse.statusText}`);
  }

  const releaseData = (await releaseResponse.json()) as any;
  const zipballUrl = releaseData.zipball_url;

  // Fetch the zipball
  const zipResponse = await fetch(zipballUrl, {
    headers: {
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
    },
  });

  if (!zipResponse.ok) {
    throw new Error(`Failed to fetch release zipball: ${zipResponse.status}`);
  }

  // Get the zip content as ArrayBuffer
  const zipArrayBuffer = await zipResponse.arrayBuffer();

  // Use JSZip to extract the contents
  const zip = await JSZip.loadAsync(zipArrayBuffer);

  // Find the root folder name
  let rootFolderName = '';
  zip.forEach((relativePath) => {
    if (!rootFolderName && relativePath.includes('/')) {
      rootFolderName = relativePath.split('/')[0];
    }
  });

  // Extract all files
  const promises = Object.keys(zip.files).map(async (filename) => {
    const zipEntry = zip.files[filename];

    // Skip directories
    if (zipEntry.dir) {
      return null;
    }

    // Skip the root folder itself
    if (filename === rootFolderName) {
      return null;
    }

    // Remove the root folder from the path
    let normalizedPath = filename;

    if (rootFolderName && filename.startsWith(rootFolderName + '/')) {
      normalizedPath = filename.substring(rootFolderName.length + 1);
    }

    // Get the file content
    const content = await zipEntry.async('string');

    return {
      name: normalizedPath.split('/').pop() || '',
      path: normalizedPath,
      content,
    };
  });

  const results = await Promise.all(promises);

  return results.filter(Boolean);
}

export async function loader({ request, context }: { request: Request; context: any }) {
  const url = new URL(request.url);
  const repo = url.searchParams.get('repo');
  const file = url.searchParams.get('file'); // New parameter for single file fetching

  if (!repo) {
    return json({ error: 'Repository name is required' }, { status: 400 });
  }

  try {
    // Access environment variables from Cloudflare context or process.env or import.meta.env
    const githubToken =
      context?.cloudflare?.env?.GITHUB_TOKEN || 
      (typeof process !== 'undefined' ? process.env?.GITHUB_TOKEN : undefined) ||
      (typeof process !== 'undefined' ? process.env?.VITE_GITHUB_ACCESS_TOKEN : undefined) ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_GITHUB_ACCESS_TOKEN : undefined);

    console.log(`Fetching GitHub template from repo: ${repo}`);
    console.log(`GitHub token available: ${!!githubToken}`);

    // Add a timeout wrapper to prevent hanging requests
    const fetchWithTimeout = async (promise: Promise<any>, timeoutMs = 30000) => {
      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Request timeout')), timeoutMs)
      );
      return Promise.race([promise, timeout]);
    };

    // If file parameter is provided, fetch only that file
    if (file) {
      console.log(`Fetching single file: ${file}`);
      const fileData = await fetchWithTimeout(
        fetchSingleFile(repo, file, githubToken),
        10000 // 10 second timeout for single file
      );
      return json(fileData);
    }

    // Otherwise, fetch all template files
    // Use the same method for both localhost and Cloudflare for consistency
    const fileList = await fetchWithTimeout(
      fetchRepoContentsCloudflare(repo, githubToken),
      30000 // 30 second timeout
    ) as any[];

    console.log(`Successfully fetched ${fileList.length} files from GitHub`);

    // Filter out .git files
    const filteredFiles = fileList.filter((file: any) => !file.path.startsWith('.git'));

    return json(filteredFiles);
  } catch (error) {
    console.error('Error processing GitHub template:', error);
    console.error('Repository:', repo);
    console.error('Error details:', error instanceof Error ? error.message : String(error));
    console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    
    // Provide more specific error messages
    let errorMessage = 'Failed to fetch template files from GitHub';
    let details = error instanceof Error ? error.message : String(error);
    
    if (details.includes('404') || details.includes('not found')) {
      errorMessage = 'Repository not found or not accessible';
      details += '. Verify the repository exists and is public, or add GITHUB_TOKEN for private repos.';
    } else if (details.includes('403') || details.includes('rate limit')) {
      errorMessage = 'GitHub API rate limit exceeded or access denied';
      details += '. Add GITHUB_TOKEN or VITE_GITHUB_ACCESS_TOKEN to your environment variables.';
    } else if (details.includes('timeout')) {
      errorMessage = 'Request timeout while fetching from GitHub';
      details += '. The repository may be too large or GitHub API is slow. Try again.';
    }

    return json(
      {
        error: errorMessage,
        details,
        repository: repo,
      },
      { status: 500 },
    );
  }
}
