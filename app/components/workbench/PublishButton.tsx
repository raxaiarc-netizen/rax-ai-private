import { useStore } from '@nanostores/react';
import { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { classNames } from '~/utils/classNames';
import { deploymentState, setDeploymentBuilding, setDeploymentSuccess, setDeploymentError } from '~/lib/stores/deploymentState';
import { workbenchStore } from '~/lib/stores/workbench';
import { webcontainer } from '~/lib/webcontainer';
import { path } from '~/utils/path';
import { streamingState } from '~/lib/stores/streaming';
import { VercelDeploymentDialog } from '~/components/deploy/VercelDeploymentDialog';
import { chatId, description } from '~/lib/persistence/useChatHistory';
import { appendMessageFunction } from '~/lib/stores/chatActions';

export function PublishButton() {
  const deployment = useStore(deploymentState);
  const isStreaming = useStore(streamingState);
  const currentChatId = useStore(chatId);
  const chatDescription = useStore(description);
  const appendMessage = useStore(appendMessageFunction);
  const [showDeploymentDialog, setShowDeploymentDialog] = useState(false);
  const [projectName, setProjectName] = useState('');

  // Load deployment state from server when component mounts
  useEffect(() => {
    const loadDeploymentState = async () => {
      if (!currentChatId) {
        console.log('No chatId available yet');
        return;
      }


      try {
        // Try to load from server first
        const response = await fetch(`/api/deployments/get?chatId=${currentChatId}`);

        if (response.ok) {
          const data = await response.json();

          if (data.deployment) {
            console.log('Loading deployment from server:', data.deployment);

            setDeploymentSuccess({
              url: data.deployment.url,
              deploymentId: data.deployment.deploymentId,
              projectId: data.deployment.projectId,
              deploymentUrl: data.deployment.deploymentUrl,
              domains: data.deployment.domains || [],
            });

            // Cache in localStorage for offline access
            localStorage.setItem(
              `cloudflare-deployment-${currentChatId}`,
              JSON.stringify(data.deployment)
            );

            console.log('Deployment state restored from server');
            return;
          }
        }
      } catch (error) {
        console.warn('Failed to load from server, trying localStorage:', error);
      }

      // Fallback to localStorage if server fails
      const storageKey = `cloudflare-deployment-${currentChatId}`;
      const storedDeployment = localStorage.getItem(storageKey);

      if (storedDeployment) {
        try {
          const deploymentData = JSON.parse(storedDeployment);
          console.log('Loading deployment from localStorage:', deploymentData);

          setDeploymentSuccess({
            url: deploymentData.url,
            deploymentId: deploymentData.deploymentId,
            projectId: deploymentData.projectId,
            deploymentUrl: deploymentData.deploymentUrl,
            domains: deploymentData.domains || [],
          });

          console.log('Deployment state restored from localStorage');
        } catch (error) {
          console.error('Failed to parse localStorage deployment:', error);
        }
      } else {
        console.log('No deployment found for this chat');
      }
    };

    loadDeploymentState();
  }, [currentChatId]);

  // Save deployment state to server and localStorage whenever it changes
  useEffect(() => {
    const saveDeploymentState = async () => {
      if (currentChatId && deployment.status === 'deployed' && deployment.url) {
        const deploymentData = {
          chatId: currentChatId,
          url: deployment.url,
          deploymentId: deployment.deploymentId || '',
          projectId: deployment.projectId || '',
          deploymentUrl: deployment.deploymentUrl || '',
          domains: deployment.domains || [],
        };

        console.log('Saving deployment state:', deploymentData);

        // Save to server
        try {
          const response = await fetch('/api/deployments/save', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(deploymentData),
          });

          if (response.ok) {
            console.log('Deployment state saved to server');
          } else {
            console.warn('Failed to save to server, only saving locally');
          }
        } catch (error) {
          console.warn('Server save failed, only saving locally:', error);
        }

        // Also save to localStorage as cache
        const storageKey = `cloudflare-deployment-${currentChatId}`;
        localStorage.setItem(storageKey, JSON.stringify(deploymentData));
        console.log('Deployment state cached locally');
      }
    };

    saveDeploymentState();
  }, [currentChatId, deployment]);

  const getIconColor = () => {
    switch (deployment.status) {
      case 'idle':
        return 'text-blue-500'; // Blue - Not published
      case 'building':
        return 'text-yellow-500'; // Yellow - Building
      case 'deployed':
        return 'text-green-500'; // Green - Live
      case 'error':
        return 'text-red-500'; // Red - Error
      default:
        return 'text-blue-500';
    }
  };

  const getBorderColor = () => {
    switch (deployment.status) {
      case 'idle':
        return 'border-blue-500'; // Blue - Not published
      case 'building':
        return 'border-yellow-500'; // Yellow - Building
      case 'deployed':
        return 'border-green-500'; // Green - Live
      case 'error':
        return 'border-red-500'; // Red - Error
      default:
        return 'border-blue-500';
    }
  };

  const handlePublish = async () => {
    console.log('PublishButton: handlePublish called');
    try {
      const artifact = workbenchStore.firstArtifact;
      console.log('PublishButton: artifact found:', artifact);


      let name = artifact?.title;

      if (!name) {
        // Fallback for imported projects or if no artifact title
        if (chatDescription) {
          name = chatDescription;
        } else {
          name = 'rax-project';
        }
      }

      setProjectName(name);
      setShowDeploymentDialog(true);
    } catch (err) {
      console.error('Publish error:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to prepare deployment';
      toast.error(errorMessage);
    }
  };

  const handleClick = () => {
    if (deployment.status === 'deployed' && deployment.url) {
      // If already deployed, show the success dialog with existing deployment info
      setShowDeploymentDialog(true);
    } else {
      // Otherwise, start publishing
      handlePublish();
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className={classNames(
          'group inline-flex items-center justify-center whitespace-nowrap text-sm font-medium',
          'transition-all duration-[300ms] ease-in-out',
          'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          'h-7 py-1 rounded-lg shadow-none overflow-hidden',
          'text-white w-[90px] px-0 gap-1.5',
          'border-[0.65px]',
          'bg-accent-500/10 hover:bg-accent-500/15',
          getBorderColor(),
        )}
        title={
          deployment.status === 'deployed' && deployment.url
            ? `Live at: ${deployment.url}`
            : deployment.status === 'error'
              ? deployment.error || 'Deployment failed'
              : 'Publish your app to Vercel'
        }
      >
        <span className={classNames('i-ph:rocket-launch w-4 h-4 transition-colors', getIconColor())} />
        Publish
      </button>

      {/* Vercel Deployment Dialog */}
      {showDeploymentDialog && (
        <VercelDeploymentDialog
          isOpen={showDeploymentDialog}
          onClose={() => setShowDeploymentDialog(false)}
          projectName={projectName}
        />
      )}
    </>
  );
}
