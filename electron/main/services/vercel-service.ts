import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import Store from 'electron-store';
import * as fs from 'fs';
import * as path from 'path';

// ─── Types ───────────────────────────────────────────────────────────────────

interface VercelProject {
    id: string;
    name: string;
    framework: string | null;
}

interface VercelDeployment {
    uid: string;
    url: string;
    state: string;
    createdAt: number;
    target: string;
    readyState: string;
}

interface SaveVercelTokenParams {
    token: string;
}

interface CreateVercelProjectParams {
    name: string;
    chatId: string;
    framework?: string;
}

interface DeployToVercelParams {
    projectName: string;
    chatId: string;
    files: Record<string, string>;
    framework?: string;
}

interface GetVercelDeploymentsParams {
    projectId: string;
}

interface IsVercelProjectAvailableParams {
    name: string;
}

interface DisconnectVercelProjectParams {
    chatId: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const VERCEL_API_BASE = 'https://api.vercel.com';

// ─── Helper Functions ────────────────────────────────────────────────────────

function getVercelToken(store: Store): string | null {
    return (store.get('vercelAccessToken') as string) || null;
}

async function validateVercelToken(token: string): Promise<boolean> {
    try {
        const response = await fetch(`${VERCEL_API_BASE}/v2/user`, {
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
        });
        return response.ok;
    } catch (error) {
        console.error('[Vercel] Error validating token:', error);
        return false;
    }
}

async function getDefaultTeamId(token: string): Promise<string | null> {
    try {
        const response = await fetch(`${VERCEL_API_BASE}/v2/teams?limit=1`, {
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
        });

        if (!response.ok) {
            return null;
        }

        const data = (await response.json()) as { teams?: Array<{ id: string }> };

        if (data.teams && data.teams.length > 0) {
            return data.teams[0].id;
        }

        return null;
    } catch (error) {
        console.error('[Vercel] Error getting team ID:', error);
        return null;
    }
}

function detectFramework(projectPath: string): string | undefined {
    try {
        const configFiles: Array<{ file: string; framework: string }> = [
            { file: 'next.config.js', framework: 'nextjs' },
            { file: 'next.config.mjs', framework: 'nextjs' },
            { file: 'next.config.ts', framework: 'nextjs' },
            { file: 'vite.config.js', framework: 'vite' },
            { file: 'vite.config.ts', framework: 'vite' },
            { file: 'vite.config.mjs', framework: 'vite' },
            { file: 'nuxt.config.js', framework: 'nuxtjs' },
            { file: 'nuxt.config.ts', framework: 'nuxtjs' },
            { file: 'astro.config.js', framework: 'astro' },
            { file: 'astro.config.mjs', framework: 'astro' },
            { file: 'astro.config.ts', framework: 'astro' },
            { file: 'svelte.config.js', framework: 'svelte' },
        ];

        for (const { file, framework } of configFiles) {
            if (fs.existsSync(path.join(projectPath, file))) {
                return framework;
            }
        }

        // Check package.json for dependencies
        const packageJsonPath = path.join(projectPath, 'package.json');
        if (fs.existsSync(packageJsonPath)) {
            const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
            const dependencies = {
                ...packageJson.dependencies,
                ...packageJson.devDependencies,
            };

            if (dependencies.next) return 'nextjs';
            if (dependencies.vite) return 'vite';
            if (dependencies.nuxt) return 'nuxtjs';
            if (dependencies.astro) return 'astro';
            if (dependencies.svelte) return 'svelte';
            if (dependencies['@angular/core']) return 'angular';
            if (dependencies.vue) return 'vue';
            if (dependencies['react-scripts']) return 'create-react-app';
            if (dependencies.gatsby) return 'gatsby';
            if (dependencies.remix) return 'remix';
        }

        return undefined;
    } catch (error) {
        console.error('[Vercel] Error detecting framework:', error);
        return undefined;
    }
}

// ─── Vercel Service ──────────────────────────────────────────────────────────

export class VercelService {
    private store: Store;

    constructor(store: Store) {
        this.store = store;
        console.log('[VercelService] Initialized');
    }

    registerIpcHandlers(): void {
        // Token management
        ipcMain.handle('vercel:save-token', this.handleSaveToken.bind(this));
        ipcMain.handle('vercel:get-token', this.handleGetToken.bind(this));
        ipcMain.handle('vercel:remove-token', this.handleRemoveToken.bind(this));

        // Project management
        ipcMain.handle('vercel:list-projects', this.handleListProjects.bind(this));
        ipcMain.handle('vercel:is-project-available', this.handleIsProjectAvailable.bind(this));
        ipcMain.handle('vercel:create-project', this.handleCreateProject.bind(this));
        ipcMain.handle('vercel:deploy', this.handleDeploy.bind(this));
        ipcMain.handle('vercel:get-deployments', this.handleGetDeployments.bind(this));
        ipcMain.handle('vercel:disconnect', this.handleDisconnect.bind(this));

        console.log('[VercelService] IPC handlers registered');
    }

    // ─── Token Handlers ─────────────────────────────────────────────────────

    private async handleSaveToken(
        _event: IpcMainInvokeEvent,
        params: SaveVercelTokenParams,
    ): Promise<void> {
        const { token } = params;

        if (!token || token.trim() === '') {
            throw new Error('Access token is required.');
        }

        const trimmedToken = token.trim();

        // Validate the token
        const isValid = await validateVercelToken(trimmedToken);
        if (!isValid) {
            throw new Error('Invalid access token. Please check your token and try again.');
        }

        this.store.set('vercelAccessToken', trimmedToken);
        console.log('[VercelService] Token saved successfully');
    }

    private async handleGetToken(): Promise<{ hasToken: boolean }> {
        const token = getVercelToken(this.store);
        return { hasToken: !!token };
    }

    private async handleRemoveToken(): Promise<void> {
        this.store.delete('vercelAccessToken');
        console.log('[VercelService] Token removed');
    }

    // ─── Project Handlers ───────────────────────────────────────────────────

    private async handleListProjects(): Promise<VercelProject[]> {
        const token = getVercelToken(this.store);
        if (!token) {
            throw new Error('Not authenticated with Vercel.');
        }

        const response = await fetch(`${VERCEL_API_BASE}/v9/projects?limit=100`, {
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
        });

        if (!response.ok) {
            throw new Error(`Failed to list projects: ${response.status} ${response.statusText}`);
        }

        const data = (await response.json()) as { projects?: any[] };

        return (data.projects || []).map((project: any) => ({
            id: project.id,
            name: project.name,
            framework: project.framework || null,
        }));
    }

    private async handleIsProjectAvailable(
        _event: IpcMainInvokeEvent,
        params: IsVercelProjectAvailableParams,
    ): Promise<{ available: boolean; error?: string }> {
        const token = getVercelToken(this.store);
        if (!token) {
            return { available: false, error: 'Not authenticated with Vercel.' };
        }

        try {
            const response = await fetch(`${VERCEL_API_BASE}/v9/projects?search=${encodeURIComponent(params.name)}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            });

            if (!response.ok) {
                return { available: false, error: 'Failed to check project availability.' };
            }

            const data = (await response.json()) as { projects?: any[] };
            const projectExists = (data.projects || []).some((p: any) => p.name === params.name);

            return {
                available: !projectExists,
                error: projectExists ? 'Project name is already taken.' : undefined,
            };
        } catch (err: any) {
            return { available: false, error: err.message || 'Unknown error' };
        }
    }

    private async handleCreateProject(
        _event: IpcMainInvokeEvent,
        params: CreateVercelProjectParams,
    ): Promise<{ projectId: string; projectName: string; deploymentUrl: string | null }> {
        const token = getVercelToken(this.store);
        if (!token) {
            throw new Error('Not authenticated with Vercel.');
        }

        console.log(`[VercelService] Creating project: ${params.name}`);

        const response = await fetch(`${VERCEL_API_BASE}/v10/projects`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                name: params.name,
                framework: params.framework || null,
            }),
        });

        if (!response.ok) {
            const errorData = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
            throw new Error(errorData.error?.message || `Failed to create project: ${response.status}`);
        }

        const projectData = (await response.json()) as { id: string; name: string };

        // Store the project info linked to the chatId
        const vercelProjects = (this.store.get('vercelProjects') as Record<string, any>) || {};
        vercelProjects[params.chatId] = {
            projectId: projectData.id,
            projectName: projectData.name,
            teamId: await getDefaultTeamId(token),
            deploymentUrl: null,
        };
        this.store.set('vercelProjects', vercelProjects);

        console.log(`[VercelService] Created project: ${projectData.id}`);

        return {
            projectId: projectData.id,
            projectName: projectData.name,
            deploymentUrl: null,
        };
    }

    // ─── Deploy Handler ─────────────────────────────────────────────────────

    private async handleDeploy(
        _event: IpcMainInvokeEvent,
        params: DeployToVercelParams,
    ): Promise<{ url: string; deploymentId: string; projectId: string }> {
        const token = getVercelToken(this.store);
        if (!token) {
            throw new Error('Not authenticated with Vercel.');
        }

        console.log(`[VercelService] Deploying project: ${params.projectName} (${Object.keys(params.files).length} files)`);

        // Check if we have an existing Vercel project for this chat
        const vercelProjects = (this.store.get('vercelProjects') as Record<string, any>) || {};
        let projectInfo = vercelProjects[params.chatId];

        // If no existing project, create one first
        if (!projectInfo) {
            const createResult = await this.handleCreateProject(
                _event,
                { name: params.projectName, chatId: params.chatId, framework: params.framework },
            );
            projectInfo = {
                projectId: createResult.projectId,
                projectName: createResult.projectName,
            };
        }

        // Convert files to Vercel deployment format
        const vercelFiles = Object.entries(params.files).map(([filePath, content]) => ({
            file: filePath.startsWith('/') ? filePath.slice(1) : filePath,
            data: content,
        }));

        // Create deployment via Vercel API
        const deployResponse = await fetch(`${VERCEL_API_BASE}/v13/deployments`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                name: projectInfo.projectName || params.projectName,
                project: projectInfo.projectId,
                files: vercelFiles,
                target: 'production',
                projectSettings: {
                    framework: params.framework || null,
                },
            }),
        });

        if (!deployResponse.ok) {
            const errorData = (await deployResponse.json().catch(() => ({}))) as { error?: { message?: string } };
            throw new Error(errorData.error?.message || `Deployment failed: ${deployResponse.status}`);
        }

        const deployData = (await deployResponse.json()) as { url: string; id: string };
        const deploymentUrl = `https://${deployData.url}`;

        // Update stored project info with deployment URL
        vercelProjects[params.chatId] = {
            ...projectInfo,
            deploymentUrl,
        };
        this.store.set('vercelProjects', vercelProjects);

        console.log(`[VercelService] Deployment successful: ${deploymentUrl}`);

        return {
            url: deploymentUrl,
            deploymentId: deployData.id,
            projectId: projectInfo.projectId,
        };
    }

    // ─── Deployment Status Handlers ─────────────────────────────────────────

    private async handleGetDeployments(
        _event: IpcMainInvokeEvent,
        params: GetVercelDeploymentsParams,
    ): Promise<VercelDeployment[]> {
        const token = getVercelToken(this.store);
        if (!token) {
            throw new Error('Not authenticated with Vercel.');
        }

        const response = await fetch(
            `${VERCEL_API_BASE}/v6/deployments?projectId=${params.projectId}&limit=5`,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            },
        );

        if (!response.ok) {
            throw new Error(`Failed to get deployments: ${response.status}`);
        }

        const data = (await response.json()) as { deployments?: any[] };

        return (data.deployments || []).map((deployment: any) => ({
            uid: deployment.uid,
            url: deployment.url,
            state: deployment.state || 'unknown',
            createdAt: deployment.createdAt || deployment.created || 0,
            target: deployment.target || 'production',
            readyState: deployment.readyState || 'unknown',
        }));
    }

    private async handleDisconnect(
        _event: IpcMainInvokeEvent,
        params: DisconnectVercelProjectParams,
    ): Promise<void> {
        const vercelProjects = (this.store.get('vercelProjects') as Record<string, any>) || {};
        delete vercelProjects[params.chatId];
        this.store.set('vercelProjects', vercelProjects);
        console.log(`[VercelService] Disconnected Vercel project for chat: ${params.chatId}`);
    }

    // ─── Utility ────────────────────────────────────────────────────────────

    /**
     * Get stored Vercel project info for a chat
     */
    getProjectForChat(chatId: string): {
        projectId: string;
        projectName: string;
        teamId: string | null;
        deploymentUrl: string | null;
    } | null {
        const vercelProjects = (this.store.get('vercelProjects') as Record<string, any>) || {};
        return vercelProjects[chatId] || null;
    }

    cleanup(): void {
        console.log('[VercelService] Cleanup');
    }
}
