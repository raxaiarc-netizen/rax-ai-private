import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'react-toastify';
import { ProjectAPI } from '~/lib/api/projectApi';
import { useNavigate } from '@remix-run/react';
import { useStore } from '@nanostores/react';
import { githubConnection } from '~/lib/stores/github';
import path from 'path-browserify';

interface ImportProjectDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType = 'local' | 'github';
type ValidationStatus = 'none' | 'valid' | 'warning' | 'error';

export function ImportProjectDialog({ isOpen, onClose }: ImportProjectDialogProps) {
  const [activeTab, setActiveTab] = useState<TabType>('local');
  const [projectName, setProjectName] = useState('');
  const [selectedPath, setSelectedPath] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [validationMessage, setValidationMessage] = useState('');
  const [validationStatus, setValidationStatus] = useState<ValidationStatus>('none');

  // GitHub tab states
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [destinationPath, setDestinationPath] = useState('');
  const [cloneProgress, setCloneProgress] = useState('');

  // Animated height for smooth tab transitions
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState<number>(0);

  useEffect(() => {
    if (contentRef.current) {
      // Use rAF to ensure the new tab content has rendered
      requestAnimationFrame(() => {
        if (contentRef.current) {
          setContentHeight(contentRef.current.scrollHeight);
        }
      });
    }
  }, [activeTab, selectedPath, validationMessage, repoUrl, branch, destinationPath, cloneProgress]);

  const navigate = useNavigate();
  const githubConnectionState = useStore(githubConnection);

  // Reset form when dialog closes
  useEffect(() => {
    if (!isOpen) {
      setProjectName('');
      setSelectedPath('');
      setRepoUrl('');
      setBranch('');
      setDestinationPath('');
      setValidationMessage('');
      setValidationStatus('none');
      setCloneProgress('');
      setActiveTab('local');
    }
  }, [isOpen]);

  // Escape key to close
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onClose]);

  // Clear tab-specific state when switching
  const handleTabSwitch = (tab: TabType) => {
    if (tab === activeTab || isLoading) return;
    setActiveTab(tab);
    setValidationMessage('');
    setValidationStatus('none');
    setCloneProgress('');
  };

  const handleSelectLocalFolder = async () => {
    if (!window.electronAPI?.projectImport) {
      toast.error('Project import is only available in desktop app');
      return;
    }

    try {
      const folderPath = await window.electronAPI.projectImport.selectLocalProject();
      if (!folderPath) {
        return;
      }

      setSelectedPath(folderPath);

      // Auto-populate project name from folder name
      const folderName = folderPath.split(path.sep).pop() || '';
      setProjectName(folderName);

      // Validate project
      const validation = await window.electronAPI.projectImport.validateProject(folderPath);
      if (!validation.valid) {
        setValidationMessage(validation.message || 'Invalid project directory');
        setValidationStatus('error');
        toast.warning(validation.message || 'Invalid project directory');
      } else if (validation.message) {
        setValidationMessage(validation.message);
        setValidationStatus('valid');
      } else {
        setValidationMessage('Valid project directory');
        setValidationStatus('valid');
      }

      // Check for duplicate import
      const duplicate = await ProjectAPI.checkDuplicateImport(folderPath);
      if (duplicate.exists) {
        setValidationMessage(`Already imported as "${duplicate.project?.name}"`);
        setValidationStatus('warning');
        toast.warning('This project has already been imported');
      }
    } catch (error) {
      console.error('[ImportDialog] Error selecting folder:', error);
      toast.error('Failed to select folder');
    }
  };

  const handleSelectDestination = async () => {
    if (!window.electronAPI?.projectImport) {
      return;
    }

    try {
      const destPath = await window.electronAPI.projectImport.selectDestinationFolder();
      if (destPath) {
        setDestinationPath(destPath);
      }
    } catch (error) {
      console.error('Error selecting destination:', error);
      toast.error('Failed to select destination folder');
    }
  };

  const handleImportLocal = async () => {
    if (!projectName.trim()) {
      toast.error('Please enter a project name');
      return;
    }

    if (!selectedPath) {
      toast.error('Please select a project folder');
      return;
    }

    setIsLoading(true);

    try {
      const result = await ProjectAPI.importLocalProject({
        name: projectName.trim(),
        localPath: selectedPath,
      });

      toast.success(`Project "${projectName}" imported!`);
      onClose();
      navigate(`/chat/${result.chatId}`);
    } catch (error) {
      console.error('[ImportDialog] Error importing project:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to import project');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportGitHub = async () => {
    if (!projectName.trim()) {
      toast.error('Please enter a project name');
      return;
    }

    if (!repoUrl.trim()) {
      toast.error('Please enter a GitHub repository URL');
      return;
    }

    if (!destinationPath) {
      toast.error('Please select a destination folder');
      return;
    }

    const isConnected = !!(githubConnectionState.user && githubConnectionState.token);
    if (!isConnected) {
      const shouldConnect = confirm(
        'GitHub connection is required for private repos. Connect your account?'
      );
      if (shouldConnect) {
        toast.info('Please connect GitHub in Settings > Integrations');
        return;
      }
    }

    setIsLoading(true);
    setCloneProgress('Cloning repository...');

    try {
      const result = await ProjectAPI.importGitHubProject({
        name: projectName.trim(),
        repoUrl: repoUrl.trim(),
        destinationPath,
        branch: branch.trim() || undefined,
        token: githubConnectionState.token || undefined,
      });

      setCloneProgress('Done!');
      toast.success(`Project "${projectName}" cloned and imported!`);
      onClose();
      navigate(`/chat/${result.chatId}`);
    } catch (error) {
      console.error('[ImportDialog] Error importing from GitHub:', error);
      setCloneProgress('');
      toast.error(error instanceof Error ? error.message : 'Failed to clone repository');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRepoUrlChange = (url: string) => {
    setRepoUrl(url);

    try {
      const repoName = url.split('/').pop()?.replace('.git', '') || '';
      if (repoName && !projectName) {
        setProjectName(repoName);
      }
    } catch {
      // Invalid URL, ignore
    }
  };

  if (!isOpen) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-md transition-all duration-300"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onClose();
        }
      }}
    >
      <div className="bg-rax-elements-background-depth-2 border border-rax-elements-borderColor/50 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200 ring-1 ring-white/10">

        {/* Header Section */}
        <div className="px-6 pt-6 pb-2 text-center">
          <h2 className="text-xl font-semibold text-rax-elements-textPrimary tracking-tight">Import Project</h2>
          <p className="text-sm text-rax-elements-textTertiary mt-1">Bring your existing code into Rax</p>
        </div>

        {/* RadioCard-style Source Selector */}
        <div className="px-6 py-4">
          <div className="grid grid-cols-2 gap-3">
            {/* Local Folder Card */}
            <button
              onClick={() => handleTabSwitch('local')}
              disabled={isLoading}
              className={`relative flex flex-col items-start gap-1.5 rounded-xl border p-4 text-left transition-all duration-200
                hover:shadow-md
                ${activeTab === 'local'
                  ? 'border-rax-elements-textTertiary bg-rax-elements-background-depth-1 text-rax-elements-textPrimary shadow-sm'
                  : 'border-rax-elements-borderColor bg-transparent text-rax-elements-textTertiary hover:border-rax-elements-textTertiary'
                }
                disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`i-ph:folder-open text-lg ${activeTab === 'local' ? 'text-white' : ''}`} />
                <span className="text-sm font-semibold">Local Folder</span>
              </div>
              <p className="text-xs text-rax-elements-textTertiary ml-7">Import from your machine</p>

              {/* Glowing green dot indicator */}
              {activeTab === 'local' && (
                <span className="absolute top-3 right-3 flex size-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-green-500 shadow-[0_0_6px_2px_rgba(34,197,94,0.6)]" />
                </span>
              )}
            </button>

            {/* GitHub Repo Card */}
            <button
              onClick={() => handleTabSwitch('github')}
              disabled={isLoading}
              className={`relative flex flex-col items-start gap-1.5 rounded-xl border p-4 text-left transition-all duration-200
                hover:shadow-md
                ${activeTab === 'github'
                  ? 'border-rax-elements-textTertiary bg-rax-elements-background-depth-1 text-rax-elements-textPrimary shadow-sm'
                  : 'border-rax-elements-borderColor bg-transparent text-rax-elements-textTertiary hover:border-rax-elements-textTertiary'
                }
                disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`i-ph:github-logo text-lg ${activeTab === 'github' ? 'text-white' : ''}`} />
                <span className="text-sm font-semibold">GitHub Repo</span>
              </div>
              <p className="text-xs text-rax-elements-textTertiary ml-7">Clone from a repository</p>

              {/* Glowing green dot indicator */}
              {activeTab === 'github' && (
                <span className="absolute top-3 right-3 flex size-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-green-500 shadow-[0_0_6px_2px_rgba(34,197,94,0.6)]" />
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Content Area — animated height */}
        <div
          className="overflow-hidden px-6 pb-6"
          style={{
            height: contentHeight > 0 ? `${contentHeight}px` : 'auto',
            transition: 'height 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <div ref={contentRef}>
            {activeTab === 'local' ? (
              <div className="space-y-5 animate-in slide-in-from-right-4 fade-in duration-300">

                {/* Folder Selection Group */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-rax-elements-textSecondary uppercase tracking-wider ml-1">
                    Project Source
                  </label>
                  <div className="flex gap-2 group">
                    <div className="flex-1 relative">
                      <input
                        type="text"
                        value={selectedPath}
                        readOnly
                        placeholder="Select a folder..."
                        className="w-full pl-10 pr-4 py-2.5 bg-rax-elements-background-depth-1 border border-rax-elements-borderColor rounded-xl text-sm text-rax-elements-textPrimary placeholder-rax-elements-textTertiary focus:outline-none focus:ring-2 focus:ring-rax-elements-button-primary-background/20 focus:border-rax-elements-button-primary-background transition-all cursor-default"
                      />
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary i-ph:folder text-lg" />
                    </div>
                    <button
                      onClick={handleSelectLocalFolder}
                      disabled={isLoading}
                      className="px-4 py-2.5 bg-rax-elements-background-depth-1 hover:bg-rax-elements-background-depth-3 border border-rax-elements-borderColor rounded-xl text-sm font-medium text-rax-elements-textSecondary hover:text-rax-elements-textPrimary transition-all shadow-sm active:scale-95"
                    >
                      Browse
                    </button>
                  </div>
                  {validationMessage && (
                    <div className={`text-xs px-3 flex items-center gap-1.5 ${validationStatus === 'valid' ? 'text-green-500' : validationStatus === 'error' ? 'text-red-500' : 'text-amber-500'}`}>
                      <span className={validationStatus === 'valid' ? 'i-ph:check-circle-fill' : validationStatus === 'error' ? 'i-ph:x-circle-fill' : 'i-ph:warning-circle-fill'} />
                      {validationMessage}
                    </div>
                  )}
                </div>

                {/* Project Name Input */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-rax-elements-textSecondary uppercase tracking-wider ml-1">
                    Project Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      placeholder="e.g., My Awesome App"
                      className="w-full pl-10 pr-4 py-2.5 bg-rax-elements-background-depth-1 border border-rax-elements-borderColor rounded-xl text-sm text-rax-elements-textPrimary placeholder-rax-elements-textTertiary focus:outline-none focus:ring-2 focus:ring-rax-elements-button-primary-background/20 focus:border-rax-elements-button-primary-background transition-all"
                      disabled={isLoading}
                    />
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary i-ph:tag text-lg" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5 animate-in slide-in-from-right-4 fade-in duration-300">

                {/* GitHub URL Input */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-rax-elements-textSecondary uppercase tracking-wider ml-1">
                    Repository Details
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={repoUrl}
                      onChange={(e) => handleRepoUrlChange(e.target.value)}
                      placeholder="https://github.com/username/repository"
                      className="w-full pl-10 pr-4 py-2.5 bg-rax-elements-background-depth-1 border border-rax-elements-borderColor rounded-xl text-sm text-rax-elements-textPrimary placeholder-rax-elements-textTertiary focus:outline-none focus:ring-2 focus:ring-rax-elements-button-primary-background/20 focus:border-rax-elements-button-primary-background transition-all"
                      disabled={isLoading}
                    />
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary i-ph:link text-lg" />
                  </div>
                </div>

                {/* Branch Input */}
                <div className="relative">
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="Branch (optional, defaults to main)"
                    className="w-full pl-10 pr-4 py-2.5 bg-rax-elements-background-depth-1 border border-rax-elements-borderColor rounded-xl text-sm text-rax-elements-textPrimary placeholder-rax-elements-textTertiary focus:outline-none focus:ring-2 focus:ring-rax-elements-button-primary-background/20 focus:border-rax-elements-button-primary-background transition-all"
                    disabled={isLoading}
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary i-ph:git-branch text-lg" />
                </div>

                {/* Destination Folder */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-rax-elements-textSecondary uppercase tracking-wider ml-1">
                    Local Destination
                  </label>
                  <div className="flex gap-2">
                    <div className="flex-1 relative">
                      <input
                        type="text"
                        value={destinationPath}
                        readOnly
                        placeholder="Choose where to clone..."
                        className="w-full pl-10 pr-4 py-2.5 bg-rax-elements-background-depth-1 border border-rax-elements-borderColor rounded-xl text-sm text-rax-elements-textPrimary placeholder-rax-elements-textTertiary focus:outline-none focus:ring-2 focus:ring-rax-elements-button-primary-background/20 focus:border-rax-elements-button-primary-background transition-all cursor-default"
                      />
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary i-ph:download-simple text-lg" />
                    </div>
                    <button
                      onClick={handleSelectDestination}
                      disabled={isLoading}
                      className="px-4 py-2.5 bg-rax-elements-background-depth-1 hover:bg-rax-elements-background-depth-3 border border-rax-elements-borderColor rounded-xl text-sm font-medium text-rax-elements-textSecondary hover:text-rax-elements-textPrimary transition-all shadow-sm active:scale-95"
                    >
                      Browse
                    </button>
                  </div>
                </div>

                {/* Project Name (Auto-filled) */}
                <div className="relative">
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="Project Name"
                    className="w-full pl-10 pr-4 py-2.5 bg-rax-elements-background-depth-1 border border-rax-elements-borderColor rounded-xl text-sm text-rax-elements-textPrimary placeholder-rax-elements-textTertiary focus:outline-none focus:ring-2 focus:ring-rax-elements-button-primary-background/20 focus:border-rax-elements-button-primary-background transition-all"
                    disabled={isLoading}
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-rax-elements-textTertiary i-ph:tag text-lg" />
                </div>

                {/* Progress Indicator */}
                {cloneProgress && (
                  <div className="flex items-center gap-3 px-4 py-3 bg-rax-elements-background-depth-1/50 border border-rax-elements-borderColor rounded-xl">
                    {isLoading && (
                      <span className="i-ph:circle-notch animate-spin text-blue-500 text-lg" />
                    )}
                    <span className="text-sm text-rax-elements-textSecondary">{cloneProgress}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Action Footer */}
        <div className="px-6 py-5 flex justify-end gap-3">
          {/* Cancel — plain ghost */}
          <button
            onClick={onClose}
            disabled={isLoading}
            className="bg-transparent border-none text-rax-elements-textSecondary hover:text-rax-elements-textPrimary px-7 py-1.5 rounded-full text-sm font-medium transition-colors duration-200 cursor-pointer outline-none"
          >
            Cancel
          </button>

          {/* Import — default variant with neon */}
          <button
            onClick={activeTab === 'local' ? handleImportLocal : handleImportGitHub}
            disabled={isLoading || !projectName.trim() || (activeTab === 'local' ? !selectedPath : !repoUrl || !destinationPath)}
            className="relative group border border-blue-500/20 bg-blue-500/5 hover:bg-blue-500/0 text-rax-elements-textPrimary px-7 py-1.5 rounded-full text-sm font-medium transition-all duration-200 cursor-pointer outline-none disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <span className="absolute h-px opacity-0 group-hover:opacity-100 transition-all duration-500 ease-in-out inset-x-0 inset-y-0 bg-gradient-to-r w-3/4 mx-auto from-transparent via-blue-500 to-transparent" />
            {isLoading ? (
              <>
                <span className="i-ph:circle-notch animate-spin text-lg" />
                {activeTab === 'local' ? 'Importing...' : 'Cloning...'}
              </>
            ) : (
              <>
                <span className={activeTab === 'local' ? 'i-ph:download-simple' : 'i-ph:git-fork'} />
                {activeTab === 'local' ? 'Import Project' : 'Clone & Import'}
              </>
            )}
            <span className="absolute group-hover:opacity-30 transition-all duration-500 ease-in-out inset-x-0 h-px -bottom-px bg-gradient-to-r w-3/4 mx-auto from-transparent via-blue-500 to-transparent" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
