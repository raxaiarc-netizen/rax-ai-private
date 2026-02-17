import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { toast } from 'react-toastify';

interface RailwayDeploymentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  projectName: string;
  files: Record<string, string>;
}

export function RailwayDeploymentDialog({
  isOpen,
  onClose,
  projectName,
  files,
}: RailwayDeploymentDialogProps) {
  const [deploying, setDeploying] = useState(false);
  const [deploymentUrl, setDeploymentUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopyUrl = async () => {
    if (deploymentUrl) {
      try {
        await navigator.clipboard.writeText(deploymentUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        toast.success('URL copied to clipboard!');
      } catch (err) {
        toast.error('Failed to copy URL');
      }
    }
  };

  const handleDeploy = async () => {
    try {
      setDeploying(true);
      setError(null);

      const response = await fetch('/api/railway-deploy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectName,
          files,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Deployment failed');
      }

      const result = await response.json();
      const deployUrl = result.url;
      setDeploymentUrl(deployUrl);
      
      // Show success with URL
      toast.success(
        <>
          Deployed successfully!{' '}
          <a href={deployUrl} target="_blank" rel="noopener noreferrer" className="underline font-semibold">
            View Live
          </a>
        </>,
        { autoClose: 8000 }
      );
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      toast.error(`Deployment failed: ${errorMessage}`);
    } finally {
      setDeploying(false);
    }
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-50" />
        <Dialog.Content className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-lg shadow-xl p-6 w-full max-w-2xl z-50">
          <Dialog.Title className="text-2xl font-bold mb-4">Deploy to Railway</Dialog.Title>

          {!deploymentUrl ? (
            <>
              <div className="mb-4">
                <p className="text-gray-600">
                  Ready to deploy <span className="font-semibold">{projectName}</span> to Railway?
                </p>
                <p className="text-sm text-gray-500 mt-2">
                  Files to deploy: {Object.keys(files).length}
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
                  <p className="text-red-800 text-sm">{error}</p>
                </div>
              )}

              <div className="flex justify-end gap-3">
                <button
                  onClick={onClose}
                  disabled={deploying}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeploy}
                  disabled={deploying}
                  className="px-4 py-2 text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
                >
                  {deploying ? (
                    <>
                      <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
                      Deploying...
                    </>
                  ) : (
                    'Deploy'
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="mb-4">
                <div className="flex items-center gap-2 mb-2">
                  <svg className="h-6 w-6 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-lg font-semibold text-green-700">Deployment Successful!</span>
                </div>
                <p className="text-gray-600 mt-2">
                  Your project is now live on Railway and will be accessible at:
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <a
                    href={deploymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 p-3 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md underline break-all font-medium transition-colors"
                  >
                    {deploymentUrl}
                  </a>
                  <button
                    onClick={handleCopyUrl}
                    className="p-3 bg-gray-100 hover:bg-gray-200 rounded-md transition-colors"
                    title="Copy URL"
                  >
                    {copied ? (
                      <svg className="h-5 w-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      <svg className="h-5 w-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                      </svg>
                    )}
                  </button>
                </div>
                <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-md">
                  <p className="text-sm text-yellow-800">
                    <strong>⏱️ Build in Progress:</strong> Railway is building your app now. This may take 1-3 minutes. 
                    The page will show a "train has not arrived" message until the build completes and your app starts.
                  </p>
                  <p className="text-sm text-yellow-700 mt-2">
                    <strong>Important:</strong> Your app must listen on <code className="bg-yellow-100 px-1 rounded">process.env.PORT</code> or Railway won't be able to route traffic to it.
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
                >
                  Close
                </button>
                <a
                  href={deploymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 text-white bg-blue-600 rounded-md hover:bg-blue-700 inline-flex items-center gap-2"
                >
                  Open Preview
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
