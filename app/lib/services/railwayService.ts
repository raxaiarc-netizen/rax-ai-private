/**
 * Railway Service
 * Handles REST and GraphQL interactions with Railway API
 */

import type {
  RailwayProject,
  RailwayEnvironment,
  RailwayService,
  RailwayDeployment,
  RailwayDomain,
  RailwayBuildLog,
  RailwayUploadResponse,
  RailwayErrorResponse,
  RailwayUser,
} from '~/types/railway';

const RAILWAY_API_ENDPOINT = 'https://backboard.railway.com/graphql/v2';
const RAILWAY_HOSTNAME = 'railway.com';

/**
 * Railway Service Client
 */
export class RailwayServiceClient {
  private token: string;

  constructor(token: string) {
    this.token = token;
  }

  /**
   * Execute GraphQL query
   */
  private async graphql<T = any>(query: string, variables?: Record<string, any>): Promise<T> {
    const response = await fetch(RAILWAY_API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.token}`,
      },
      body: JSON.stringify({
        query,
        variables,
      }),
    });

    if (!response.ok) {
      throw new Error(`Railway API error: ${response.status} ${response.statusText}`);
    }

    const result = await response.json();

    if (result.errors) {
      const errorMessage = result.errors.map((e: any) => e.message).join(', ');
      throw new Error(`GraphQL error: ${errorMessage}`);
    }

    return result.data;
  }

  /**
   * Get current user information
   */
  async getCurrentUser(): Promise<RailwayUser> {
    const query = `
      query {
        me {
          id
          name
          email
          avatar
        }
      }
    `;

    const data = await this.graphql(query);
    return data.me;
  }

  /**
   * Create a new Railway project
   */
  async createProject(name: string, description?: string): Promise<RailwayProject> {
    // Use lowercase mutation name to match Railway's GraphQL schema
    const query = `
      mutation projectCreate($input: ProjectCreateInput!) {
        projectCreate(input: $input) {
          id
          name
          description
          createdAt
          updatedAt
        }
      }
    `;

    // Build input object, only include description if provided
    const input: any = { name };
    if (description) {
      input.description = description;
    }

    const variables = { input };

    const data = await this.graphql(query, variables);
    return data.projectCreate;
  }

  /**
   * Create a new environment in a project
   */
  async createEnvironment(projectId: string, name: string = 'production'): Promise<RailwayEnvironment> {
    const query = `
      mutation EnvironmentCreate($input: EnvironmentCreateInput!) {
        environmentCreate(input: $input) {
          id
          name
          projectId
          createdAt
        }
      }
    `;

    const variables = {
      input: {
        projectId,
        name,
      },
    };

    const data = await this.graphql(query, variables);
    return data.environmentCreate;
  }

  /**
   * Get project environments
   */
  async getProjectEnvironments(projectId: string): Promise<RailwayEnvironment[]> {
    const query = `
      query Project($id: String!) {
        project(id: $id) {
          environments {
            edges {
              node {
                id
                name
                projectId
                createdAt
              }
            }
          }
        }
      }
    `;

    const data = await this.graphql(query, { id: projectId });
    return data.project.environments.edges.map((edge: any) => edge.node);
  }

  /**
   * Create a new service in a project
   */
  async createService(
    projectId: string,
    environmentId: string,
    name: string,
  ): Promise<RailwayService> {
    const query = `
      mutation ServiceCreate($input: ServiceCreateInput!) {
        serviceCreate(input: $input) {
          id
          name
          projectId
          createdAt
          updatedAt
        }
      }
    `;

    const variables = {
      input: {
        projectId,
        environmentId,
        name,
      },
    };

    const data = await this.graphql(query, variables);
    return data.serviceCreate;
  }

  /**
   * Upload deployment tarball to Railway
   * This uses Railway's REST endpoint, not GraphQL
   */
  async uploadDeployment(
    projectId: string,
    environmentId: string,
    serviceId: string,
    tarballBytes: Uint8Array,
    message?: string,
  ): Promise<RailwayUploadResponse> {
    const url = new URL(
      `/project/${projectId}/environment/${environmentId}/up`,
      `https://backboard.${RAILWAY_HOSTNAME}`,
    );

    url.searchParams.set('serviceId', serviceId);
    if (message) {
      url.searchParams.set('message', message);
    }

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data',
        Authorization: `Bearer ${this.token}`,
      },
      body: tarballBytes,
    });

    if (!response.ok) {
      // Handle specific error cases
      if (response.status === 400) {
        const errorData: RailwayErrorResponse = await response.json();
        throw new Error(`Upload failed: ${errorData.message}`);
      }

      if (response.status === 413) {
        const errorText = await response.text();
        throw new Error(`File too large: ${errorText}`);
      }

      throw new Error(`Upload failed with status ${response.status}: ${response.statusText}`);
    }

    const data: RailwayUploadResponse = await response.json();
    return data;
  }

  /**
   * Get deployment status
   */
  async getDeploymentStatus(deploymentId: string): Promise<RailwayDeployment> {
    const query = `
      query Deployment($id: String!) {
        deployment(id: $id) {
          id
          status
          createdAt
          updatedAt
          meta {
            buildLog
          }
        }
      }
    `;

    const data = await this.graphql(query, { id: deploymentId });
    return data.deployment;
  }

  /**
   * Get deployment logs
   */
  async getDeploymentLogs(deploymentId: string, limit: number = 100): Promise<RailwayBuildLog[]> {
    const query = `
      query DeploymentLogs($deploymentId: String!, $limit: Int!) {
        deploymentLogs(deploymentId: $deploymentId, limit: $limit) {
          timestamp
          message
          level
        }
      }
    `;

    const data = await this.graphql(query, { deploymentId, limit });
    return data.deploymentLogs || [];
  }

  /**
   * List domains for a service
   */
  async listServiceDomains(serviceId: string): Promise<RailwayDomain[]> {
    const query = `
      query Service($id: String!) {
        service(id: $id) {
          domains {
            id
            domain
            status
            serviceId
            createdAt
          }
        }
      }
    `;

    const data = await this.graphql(query, { id: serviceId });
    return data.service.domains || [];
  }

  /**
   * Generate a public Railway domain for a service
   */
  async generatePublicDomain(
    serviceId: string,
    environmentId: string,
  ): Promise<RailwayDomain> {
    const query = `
      mutation ServiceDomainCreate($input: ServiceDomainCreateInput!) {
        serviceDomainCreate(input: $input) {
          id
          domain
          serviceId
          createdAt
        }
      }
    `;

    const variables = {
      input: {
        serviceId,
        environmentId,
      },
    };

    const data = await this.graphql(query, variables);
    return data.serviceDomainCreate;
  }

  /**
   * Add custom domain to service
   */
  async addCustomDomain(serviceId: string, domain: string): Promise<RailwayDomain> {
    const query = `
      mutation CustomDomainCreate($input: CustomDomainCreateInput!) {
        customDomainCreate(input: $input) {
          id
          domain
          status
          serviceId
          createdAt
        }
      }
    `;

    const variables = {
      input: {
        serviceId,
        domain,
      },
    };

    const data = await this.graphql(query, variables);
    return data.customDomainCreate;
  }

  /**
   * Remove custom domain
   */
  async removeCustomDomain(domainId: string): Promise<boolean> {
    const query = `
      mutation CustomDomainDelete($id: String!) {
        customDomainDelete(id: $id)
      }
    `;

    const data = await this.graphql(query, { id: domainId });
    return data.customDomainDelete;
  }

  /**
   * Update service environment variables
   */
  async updateServiceVariables(
    serviceId: string,
    environmentId: string,
    variables: Record<string, string>,
  ): Promise<boolean> {
    // Railway uses variableUpsert mutation for each variable
    const mutations = Object.entries(variables).map(([key, value], index) => {
      return {
        query: `
          mutation VariableUpsert${index}($input: VariableUpsertInput!) {
            variableUpsert(input: $input)
          }
        `,
        variables: {
          input: {
            serviceId,
            environmentId,
            name: key,
            value,
          },
        },
      };
    });

    // Execute all mutations
    try {
      await Promise.all(mutations.map((m) => this.graphql(m.query, m.variables)));
      return true;
    } catch (error) {
      console.error('Error updating service variables:', error);
      return false;
    }
  }

  /**
   * List user's projects
   */
  async listProjects(): Promise<RailwayProject[]> {
    const query = `
      query {
        projects {
          edges {
            node {
              id
              name
              description
              createdAt
              updatedAt
            }
          }
        }
      }
    `;

    const data = await this.graphql(query);
    return data.projects.edges.map((edge: any) => edge.node);
  }

  /**
   * List services in a project
   */
  async listProjectServices(projectId: string): Promise<RailwayService[]> {
    const query = `
      query Project($id: String!) {
        project(id: $id) {
          services {
            edges {
              node {
                id
                name
                projectId
                createdAt
                updatedAt
              }
            }
          }
        }
      }
    `;

    const data = await this.graphql(query, { id: projectId });
    return data.project.services.edges.map((edge: any) => edge.node);
  }

  /**
   * Redeploy an existing deployment
   */
  async redeployDeployment(deploymentId: string): Promise<{ id: string }> {
    const query = `
      mutation DeploymentRedeploy($id: String!) {
        deploymentRedeploy(id: $id) {
          id
        }
      }
    `;

    const data = await this.graphql(query, { id: deploymentId });
    return data.deploymentRedeploy;
  }
}

/**
 * Create Railway service client instance
 */
export function createRailwayClient(token: string): RailwayServiceClient {
  return new RailwayServiceClient(token);
}
