import { useState } from 'react';
import { ImportProjectDialog } from './ImportProjectDialog';

interface ImportProjectButtonProps {
  variant?: 'default' | 'landing';
}

/**
 * Button to trigger project import (Electron only)
 */
export function ImportProjectButton({ variant = 'default' }: ImportProjectButtonProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  // Only show in Electron environment
  const isElectron = typeof window !== 'undefined' && !!(window as any).electronAPI?.projectImport;

  if (!isElectron) {
    return null;
  }

  const buttonClass = variant === 'landing'
    ? "flex items-center gap-2 px-4 py-2.5 rounded-lg border border-rax-elements-borderColor bg-transparent hover:bg-rax-elements-background-depth-1 hover:border-rax-accent-primary hover:scale-[1.02] transition-all duration-200 active:scale-[0.98] text-rax-elements-textPrimary font-medium"
    : "px-3 py-1.5 bg-bolt-elements-button-primary-background hover:bg-bolt-elements-button-primary-backgroundHover text-bolt-elements-button-primary-text rounded-md text-sm font-medium transition-colors flex items-center gap-1.5";

  return (
    <>
      <button
        onClick={() => setIsDialogOpen(true)}
        className={buttonClass}
        title="Import an existing project from your computer or GitHub"
      >
        <span className="i-ph:download-simple text-5" />
        <span className="text-sm">Import Project</span>
        {variant === 'landing' && <span className="i-ph:arrow-right text-4" />}
      </button>

      <ImportProjectDialog isOpen={isDialogOpen} onClose={() => setIsDialogOpen(false)} />
    </>
  );
}
