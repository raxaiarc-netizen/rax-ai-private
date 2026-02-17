import { atom } from 'nanostores';

export type DeploymentStatus = 'idle' | 'building' | 'deployed' | 'error';

export interface DeploymentState {
  status: DeploymentStatus;
  url: string | null;
  deploymentId: string | null;
  projectId: string | null;
  deploymentUrl: string | null;
  domains: string[];
  error: string | null;
}

const initialState: DeploymentState = {
  status: 'idle',
  url: null,
  deploymentId: null,
  projectId: null,
  deploymentUrl: null,
  domains: [],
  error: null,
};

export const deploymentState = atom<DeploymentState>(initialState);

// Actions
export function setDeploymentBuilding() {
  deploymentState.set({
    ...deploymentState.get(),
    status: 'building',
    error: null,
  });
}

export function setDeploymentSuccess(data: {
  url: string;
  deploymentId: string;
  projectId: string;
  deploymentUrl?: string;
  domains?: string[];
}) {
  deploymentState.set({
    status: 'deployed',
    url: data.url,
    deploymentId: data.deploymentId,
    projectId: data.projectId,
    deploymentUrl: data.deploymentUrl || null,
    domains: data.domains || [],
    error: null,
  });
}

export function setDeploymentError(error: string) {
  deploymentState.set({
    ...deploymentState.get(),
    status: 'error',
    error,
  });
}

export function resetDeploymentState() {
  deploymentState.set(initialState);
}
