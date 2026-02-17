import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { IconButton } from '~/components/ui/IconButton';
import { classNames } from '~/utils/classNames';
import { workingDirectoryStore } from '~/lib/stores/workingDirectory';
import { toast } from 'react-toastify';
import { IS_ELECTRON } from '~/lib/runtime/factory';

interface DirectorySelectorProps {
  disabled?: boolean;
}

export const DirectorySelector: React.FC<DirectorySelectorProps> = ({ disabled }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [isSelecting, setIsSelecting] = useState(false);

  const handleSelectDirectory = async () => {
    if (!IS_ELECTRON) {
      toast.error('Directory selection is only available in the desktop app');
      return;
    }

    setIsSelecting(true);
    try {
      // Use Electron API to select directory
      const result = await window.electronAPI?.selectDirectory();

      if (result && !result.canceled && result.filePaths && result.filePaths.length > 0) {
        const path = result.filePaths[0];
        setSelectedPath(path);
        toast.success(`Selected directory: ${path}`);
      }
    } catch (error) {
      console.error('Error selecting directory:', error);
      toast.error('Failed to select directory');
    } finally {
      setIsSelecting(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedPath) {
      toast.error('Please select a directory first');
      return;
    }

    try {
      // Set the custom path in the store
      workingDirectoryStore.setCustomPath(selectedPath);

      // Reinitialize the working directory in the runtime
      const { initializeWorkingDirectory } = await import('~/lib/runtime/factory');
      const { chatId } = await import('~/lib/persistence/useChatHistory');
      const currentChatId = chatId.get();

      if (currentChatId) {
        await initializeWorkingDirectory(currentChatId);
        toast.success('Working directory set and initialized successfully');
      } else {
        toast.success('Working directory set successfully (will apply to next chat)');
      }

      setIsOpen(false);
      setSelectedPath('');
    } catch (error) {
      console.error('Error setting working directory:', error);
      toast.error('Failed to set working directory');
    }
  };

  const handleReset = () => {
    workingDirectoryStore.reset();
    setSelectedPath('');
    toast.info('Reset to default working directory');
    setIsOpen(false);
  };

  const currentPath = workingDirectoryStore.getCustomPath();

  if (!IS_ELECTRON) {
    return null; // Don't show the button in web mode
  }

  return (
    <Dialog.Root open={isOpen} onOpenChange={setIsOpen}>
      <Dialog.Trigger asChild>
        <IconButton
          title={currentPath ? `Working directory: ${currentPath}` : 'Select working directory'}
          disabled={disabled}
          className={classNames(
            'transition-all',
            currentPath ? '!bg-rax-elements-item-backgroundAccent !text-rax-elements-item-contentAccent' : ''
          )}
        >
          <div className="i-ph:folder-open text-xl" />
        </IconButton>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-50 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-rax-elements-background-depth-2 rounded-2xl shadow-2xl border border-rax-elements-borderColor p-6 w-full max-w-md z-50">
          <Dialog.Title className="text-xl font-semibold text-rax-elements-textPrimary mb-4">
            Select Working Directory
          </Dialog.Title>

          <Dialog.Description className="text-sm text-rax-elements-textSecondary mb-6">
            Choose where your app files will be saved on your device. The terminal and editor will use this location.
          </Dialog.Description>

          <div className="space-y-4">
            {currentPath && (
              <div className="p-3 bg-rax-elements-background-depth-1 rounded-lg">
                <p className="text-xs text-rax-elements-textTertiary mb-1">Current directory:</p>
                <p className="text-sm text-rax-elements-textPrimary font-mono break-all">{currentPath}</p>
              </div>
            )}

            {selectedPath && (
              <div className="p-3 bg-accent-500/10 border border-accent-500/30 rounded-lg">
                <p className="text-xs text-rax-elements-textTertiary mb-1">Selected directory:</p>
                <p className="text-sm text-rax-elements-textPrimary font-mono break-all">{selectedPath}</p>
              </div>
            )}

            <button
              onClick={handleSelectDirectory}
              disabled={isSelecting}
              className={classNames(
                'w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg',
                'bg-rax-elements-background-depth-1 hover:bg-rax-elements-background-depth-3',
                'border border-rax-elements-borderColor',
                'text-rax-elements-textPrimary transition-colors',
                isSelecting && 'opacity-50 cursor-not-allowed'
              )}
            >
              <div className="i-ph:folder-open text-xl" />
              {isSelecting ? 'Selecting...' : 'Browse Directories'}
            </button>

            <div className="flex gap-2 pt-2">
              {currentPath && (
                <button
                  onClick={handleReset}
                  className="flex-1 px-4 py-2 rounded-lg bg-rax-elements-background-depth-1 hover:bg-rax-elements-background-depth-3 text-rax-elements-textSecondary transition-colors border border-rax-elements-borderColor"
                >
                  Reset to Default
                </button>
              )}

              <button
                onClick={handleConfirm}
                disabled={!selectedPath}
                className={classNames(
                  'flex-1 px-4 py-2 rounded-lg transition-colors',
                  selectedPath
                    ? 'bg-accent-500 hover:bg-accent-600 text-white'
                    : 'bg-rax-elements-background-depth-1 text-rax-elements-textTertiary cursor-not-allowed'
                )}
              >
                Confirm
              </button>
            </div>
          </div>

          <Dialog.Close asChild>
            <button
              className="absolute top-4 right-4 p-1 rounded-lg hover:bg-rax-elements-background-depth-1 text-rax-elements-textTertiary transition-colors"
              aria-label="Close"
            >
              <div className="i-ph:x text-xl" />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
