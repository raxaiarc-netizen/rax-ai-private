import * as Dialog from '@radix-ui/react-dialog';
import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useCloudfareDeploy } from './CloudflareDeploy.client';
import { classNames } from '~/utils/classNames';
import { chatId as chatIdAtom } from '~/lib/persistence';
import { getSupabaseBrowserClient } from '~/lib/supabase/client';

interface CloudflareDeploymentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  projectName: string;
}

interface DeploymentInfo {
  url: string;
  frontendUrl: string;
  subdomain: string;
  deployedAt?: string;
  isExisting?: boolean;
}

export function CloudflareDeploymentDialog({ isOpen, onClose, projectName }: CloudflareDeploymentDialogProps) {
  const { isDeploying, handleDeploy } = useCloudfareDeploy();
  const [deploymentResult, setDeploymentResult] = useState<DeploymentInfo | null>(null);
  const [isLoadingDeployment, setIsLoadingDeployment] = useState(false);

  const loadExistingDeployment = useCallback(async () => {
    try {
      setIsLoadingDeployment(true);
      const currentChatId = chatIdAtom.get();

      if (!currentChatId) {
        setIsLoadingDeployment(false);
        return;
      }

      // Get Supabase session token for authentication
      const supabase = getSupabaseBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();

      const headers: HeadersInit = {
        'Content-Type': 'application/json',
      };

      // Add Authorization header if we have a session
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const response = await fetch(`/api/cloudflare-deployment/${currentChatId}`, {
        credentials: 'include', // Still include cookies as fallback
        headers,
      });

      if (response.ok) {
        const data = await response.json();

        if (data.deployment) {
          setDeploymentResult({
            url: data.deployment.url,
            frontendUrl: data.deployment.frontendUrl || '',
            subdomain: data.deployment.subdomain,
            deployedAt: data.deployment.deployedAt,
            isExisting: true,
          });
        }
      } else {
        const errorText = await response.text();
        console.error('Failed to load deployment:', response.status, errorText);
      }
    } catch (error) {
      console.error('Error loading deployment:', error);
    } finally {
      setIsLoadingDeployment(false);
    }
  }, []);

  // Fetch existing deployment info when dialog opens
  useEffect(() => {
    if (isOpen) {
      // Always clear and refetch when dialog opens
      setDeploymentResult(null);
      loadExistingDeployment();
    }
  }, [isOpen, loadExistingDeployment]);

  const handleDeployClick = async () => {
    const result = await handleDeploy();

    if (result && result.success) {
      setDeploymentResult({
        url: result.url,
        frontendUrl: result.frontendUrl,
        subdomain: result.subdomain,
        deployedAt: new Date().toISOString(),
        isExisting: false, // Show success screen first
      });
    }
  };

  const handleClose = () => {
    // Don't clear deployment result - keep it for next time
    onClose();
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={handleClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-max bg-black/65 backdrop-blur-sm" />
        <div className="fixed inset-0 z-max flex items-center justify-center p-4 pointer-events-none">
          <Dialog.Content
            className="bg-[#1a1a1a] border border-gray-800 rounded-2xl shadow-2xl p-0 w-full max-w-[420px] overflow-hidden pointer-events-auto ring-1 ring-black/20"
          >
            {isLoadingDeployment ? (
              <div className="flex flex-col items-center justify-center py-12 space-y-4">
                <div className="i-svg-spinners:90-ring-with-bg text-3xl text-white" />
                <p className="text-sm text-gray-400 font-medium">Loading info...</p>
              </div>
            ) : deploymentResult && deploymentResult.isExisting ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col"
              >
                <div className="p-8 text-center">
                  <div className="w-16 h-16 rounded-full bg-blue-500/10 flex items-center justify-center mx-auto mb-5 ring-1 ring-blue-500/20 shadow-lg shadow-blue-500/10">
                    <div className="i-ph:cloud-check text-3xl text-blue-400" />
                  </div>
                  <Dialog.Title className="text-xl font-bold text-white mb-2 tracking-tight">
                    Published
                  </Dialog.Title>
                  <Dialog.Description className="text-base text-gray-400 leading-relaxed">
                    Your app is live. You can publish changes or view the deployment.
                  </Dialog.Description>
                </div>

                <div className="px-6 pb-6 space-y-4">
                  <div className="group bg-[#0f0f0f] border border-white/5 transition-all duration-200 rounded-xl p-4 shadow-inner">
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">App URL</div>
                    <div className="flex items-center gap-3">
                      <a
                        href={deploymentResult.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-400 font-medium truncate flex-1 hover:text-blue-300 hover:underline decoration-blue-500/30 underline-offset-4 transition-colors"
                      >
                        {deploymentResult.url}
                      </a>
                      <div className="flex gap-1">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(deploymentResult.url);
                          }}
                          className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-gray-400 hover:text-white"
                          title="Copy URL"
                        >
                          <div className="i-ph:copy w-4 h-4" />
                        </button>
                        <a
                          href={deploymentResult.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-gray-400 hover:text-white"
                          title="Open in new tab"
                        >
                          <div className="i-ph:arrow-square-out w-4 h-4" />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-6 border-t border-white/5 flex gap-3 bg-[#0f0f0f]">
                  <button
                    onClick={handleClose}
                    disabled={isDeploying}
                    className={classNames(
                      'flex-1 px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-200',
                      'bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-white/5',
                      isDeploying && 'opacity-50 cursor-not-allowed',
                    )}
                  >
                    Close
                  </button>
                  <button
                    onClick={handleDeployClick}
                    disabled={isDeploying}
                    className={classNames(
                      'flex-1 px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20',
                      'bg-blue-600 hover:bg-blue-500 text-white',
                      isDeploying ? 'opacity-70 cursor-not-allowed' : 'hover:-translate-y-0.5',
                    )}
                  >
                    {isDeploying ? (
                      <>
                        <div className="i-svg-spinners:90-ring-with-bg" />
                        Publishing...
                      </>
                    ) : (
                      <>
                        <div className="i-ph:upload-simple" />
                        Publish Changes
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            ) : !deploymentResult ? (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col text-center p-8"
              >
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 mx-auto mb-6">
                  <div className="i-ph:rocket-launch text-3xl text-white" />
                </div>

                <Dialog.Title className="text-xl font-bold text-white mb-3">
                  Publish
                </Dialog.Title>

                <p className="text-base text-gray-400 mb-6 leading-relaxed">
                  Project not published. Publish to proceed.
                </p>

                <button
                  onClick={handleDeployClick}
                  disabled={isDeploying}
                  className={classNames(
                    'w-full px-4 py-3 rounded-xl text-sm font-bold transition-all duration-200 flex items-center justify-center gap-2',
                    'bg-white text-black hover:bg-gray-100',
                    'shadow-lg shadow-white/5',
                    isDeploying ? 'opacity-70 cursor-not-allowed' : 'hover:-translate-y-0.5 hover:shadow-xl hover:shadow-white/10',
                  )}
                >
                  {isDeploying ? (
                    <>
                      <div className="i-svg-spinners:90-ring-with-bg text-black" />
                      Publishing...
                    </>
                  ) : (
                    <>
                      Publish
                    </>
                  )}
                </button>


              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-col"
              >
                <div className="p-8 text-center bg-gradient-to-b from-green-500/10 to-transparent">
                  <div className="w-16 h-16 rounded-full bg-green-500/20 flex items-center justify-center mx-auto mb-5 ring-1 ring-green-500/30 shadow-lg shadow-green-500/10 animate-in zoom-in duration-300">
                    <div className="i-ph:check-circle-fill text-4xl text-green-400" />
                  </div>
                  <Dialog.Title className="text-xl font-bold text-white mb-2">
                    Published Successfully!
                  </Dialog.Title>
                  <Dialog.Description className="text-base text-gray-400">
                    Your application is now live
                  </Dialog.Description>
                </div>

                <div className="px-6 pb-6 space-y-4">
                  <div className="bg-[#0f0f0f] border border-white/5 rounded-xl overflow-hidden shadow-inner">
                    <div className="p-4 bg-white/5 border-b border-white/5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Live URL</span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(deploymentResult.url);
                          }}
                          className="p-1.5 hover:bg-white/10 rounded transition-colors text-gray-400 hover:text-white"
                          title="Copy URL"
                        >
                          <div className="i-ph:copy text-sm" />
                        </button>
                      </div>
                    </div>
                    <div className="p-4">
                      <a
                        href={deploymentResult.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-400 hover:text-blue-300 font-medium break-all flex items-center gap-2 group transition-colors"
                      >
                        {deploymentResult.url}
                        <div className="i-ph:arrow-square-out opacity-0 group-hover:opacity-100 transition-opacity" />
                      </a>
                    </div>
                  </div>
                </div>

                <div className="p-6 border-t border-white/5 flex justify-center bg-[#0f0f0f]">
                  <button
                    onClick={handleClose}
                    className={classNames(
                      'w-full px-4 py-2.5 rounded-xl text-sm font-bold transition-all duration-200',
                      'bg-white text-black hover:bg-gray-100 shadow-lg shadow-white/5 hover:-translate-y-0.5',
                    )}
                  >
                    Done
                  </button>
                </div>
              </motion.div>
            )}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
