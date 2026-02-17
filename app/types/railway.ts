export interface RailwayDeploymentInfo {
  deploymentId: string;
  url: string;
  logsUrl: string;
  deploymentDomain: string;
  projectId: string;
  environmentId: string;
  serviceId: string;
}

export interface RailwayProject {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RailwayEnvironment {
  id: string;
  name: string;
  projectId: string;
  createdAt: string;
}

export interface RailwayService {
  id: string;
  name: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
}

export interface RailwayDeployment {
  id: string;
  status: 'INITIALIZING' | 'BUILDING' | 'DEPLOYING' | 'ACTIVE' | 'FAILED' | 'CRASHED' | 'REMOVED';
  createdAt: string;
  updatedAt: string;
  meta?: {
    buildLog?: string;
  };
}

export interface RailwayDomain {
  id: string;
  domain: string;
  status: 'pending' | 'active' | 'failed';
  serviceId: string;
  createdAt: string;
}

export interface RailwayBuildLog {
  timestamp: string;
  message: string;
  level: 'info' | 'error' | 'warn';
}

export interface WebsiteMetadata {
  title: string;
  description: string;
  icon: string;
  ogImage: string;
}

export interface RailwayConnection {
  user: RailwayUser | null;
  token: string;
  stats?: {
    projects: RailwayProject[];
    totalProjects: number;
  };
}

export interface RailwayUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

export interface RailwayUploadResponse {
  deployment_id: string;
  url: string;
  logs_url: string;
  deployment_domain: string;
}

export interface RailwayErrorResponse {
  message: string;
}
