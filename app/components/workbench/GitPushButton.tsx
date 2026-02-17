import { useState, useEffect } from 'react';
import { toast } from 'react-toastify';

interface GitPushButtonProps {
  projectLocalPath: string | null;
  gitRemoteUrl: string | null;
}

export function GitPushButton({ projectLocalPath, gitRemoteUrl }: GitPushButtonProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [isPushing, setIsPushing] = useState(false);
  const [changedFiles, setChangedFiles] = useState<string[]>([]);
  const [gitStatus, setGitStatus] = useState<{
    currentBranch: string;
    uncommittedChanges: number;
  } | null>(null);

  const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI?.projectImport;

  // Hide button if no Git remote or not Electron
  if (!isElectron || !gitRemoteUrl || !projectLocalPath) {
    return null;
  }

  // Load Git status when button is rendered
  useEffect(() => {
    loadGitStatus();
  }, [projectLocalPath]);

  const loadGitStatus = async () => {
    if (!projectLocalPath || !window.electronAPI?.projectImport) {
      return;
    }

    try {
      const status = await window.electronAPI.projectImport.getGitStatus(projectLocalPath);
      if (status) {
        setGitStatus({
          currentBranch: status.currentBranch,
          uncommittedChanges: status.uncommittedChanges,
        });
      }
    } catch (error) {
      console.error('Error loading Git status:', error);
    }
  };

  const handleOpenDialog = async () => {
    if (!projectLocalPath || !window.electronAPI?.projectImport) {
      return;
    }

    try {
      // Load changed files
      const files = await window.electronAPI.projectImport.getChangedFiles(projectLocalPath);
      setChangedFiles(files);

      // Reload status
      await loadGitStatus();

      if (files.length === 0) {
        toast.info('No changes to commit');
        return;
      }

      setIsDialogOpen(true);
    } catch (error) {
      console.error('Error loading changed files:', error);
      toast.error('Failed to load changes');
    }
  };

  const handlePush = async () => {
    if (!commitMessage.trim()) {
      toast.error('Please enter a commit message');
      return;
    }

    if (!projectLocalPath || !window.electronAPI?.projectImport) {
      return;
    }

    setIsPushing(true);

    try {
      // Commit changes
      const commitResult = await window.electronAPI.projectImport.commitChanges(
        projectLocalPath,
        commitMessage.trim()
      );

      if (!commitResult.success) {
        throw new Error(commitResult.error || 'Failed to commit changes');
      }

      // Push to remote
      const pushResult = await window.electronAPI.projectImport.pushToGitRemote(
        projectLocalPath,
        'origin',
        gitStatus?.currentBranch
      );

      if (!pushResult.success) {
        throw new Error(pushResult.error || 'Failed to push changes');
      }

      toast.success('Changes pushed successfully!');
      setIsDialogOpen(false);
      setCommitMessage('');

      // Reload status
      await loadGitStatus();
    } catch (error) {
      console.error('Error pushing changes:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to push changes');
    } finally {
      setIsPushing(false);
    }
  };

  return (
    <>
      <button
        onClick={handleOpenDialog}
        className="relative px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium transition-colors flex items-center gap-2"
        title={`Push changes to ${gitRemoteUrl}`}
      >
        <svg
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
        Push Changes
        {gitStatus && gitStatus.uncommittedChanges > 0 && (
          <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full text-xs flex items-center justify-center">
            {gitStatus.uncommittedChanges}
          </span>
        )}
      </button>

      {/* Push Dialog */}
      {isDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-bolt-elements-background-depth-2 border border-bolt-elements-borderColor rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between p-6 border-b border-bolt-elements-borderColor">
              <div>
                <h2 className="text-xl font-semibold text-bolt-elements-textPrimary">Push Changes</h2>
                {gitStatus && (
                  <p className="text-sm text-bolt-elements-textSecondary mt-1">
                    Branch: <span className="font-mono">{gitStatus.currentBranch}</span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setIsDialogOpen(false)}
                className="text-bolt-elements-textSecondary hover:text-bolt-elements-textPrimary transition-colors"
                disabled={isPushing}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {/* Changed Files */}
              <div>
                <label className="block text-sm font-medium text-bolt-elements-textPrimary mb-2">
                  Changed Files ({changedFiles.length})
                </label>
                <div className="max-h-48 overflow-y-auto bg-bolt-elements-background-depth-1 border border-bolt-elements-borderColor rounded p-3">
                  {changedFiles.length > 0 ? (
                    <ul className="space-y-1">
                      {changedFiles.map((file, index) => (
                        <li key={index} className="text-sm font-mono text-bolt-elements-textSecondary flex items-center gap-2">
                          <svg className="w-4 h-4 flex-shrink-0 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          {file}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-bolt-elements-textTertiary">No changes</p>
                  )}
                </div>
              </div>

              {/* Commit Message */}
              <div>
                <label className="block text-sm font-medium text-bolt-elements-textPrimary mb-2">
                  Commit Message *
                </label>
                <textarea
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="Enter a commit message..."
                  rows={4}
                  className="w-full px-3 py-2 bg-bolt-elements-background-depth-1 border border-bolt-elements-borderColor rounded text-bolt-elements-textPrimary placeholder-bolt-elements-textTertiary resize-none"
                  disabled={isPushing}
                  autoFocus
                />
              </div>

              {/* Remote Info */}
              <div className="p-3 bg-bolt-elements-background-depth-1 border border-bolt-elements-borderColor rounded">
                <p className="text-sm text-bolt-elements-textSecondary">
                  <span className="font-medium">Remote:</span>{' '}
                  <span className="font-mono text-bolt-elements-textPrimary">{gitRemoteUrl}</span>
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-3 p-6 border-t border-bolt-elements-borderColor">
              <button
                onClick={() => setIsDialogOpen(false)}
                disabled={isPushing}
                className="px-4 py-2 border border-bolt-elements-borderColor rounded text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-1 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handlePush}
                disabled={isPushing || !commitMessage.trim()}
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              >
                {isPushing ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Pushing...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Commit & Push
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
