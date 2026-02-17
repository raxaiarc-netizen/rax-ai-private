import * as Dialog from '@radix-ui/react-dialog';
import { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { classNames } from '~/utils/classNames';
import { chatId as chatIdAtom } from '~/lib/persistence';
import { workbenchStore } from '~/lib/stores/workbench';
import { getRuntime } from '~/lib/runtime/factory';
import { toast } from 'react-toastify';

interface VercelDeploymentDialogProps {
    isOpen: boolean;
    onClose: () => void;
    projectName: string;
}

interface VercelProjectInfo {
    projectId: string;
    projectName: string;
    deploymentUrl: string | null;
}

type DeploymentStep = 'token-setup' | 'ready' | 'building' | 'deploying' | 'success' | 'error';

// Access Electron IPC
function getElectronAPI(): any {
    return (window as any).electronAPI;
}

function isElectron(): boolean {
    return !!getElectronAPI()?.vercel;
}

const SKIP_DIRS = new Set([
    'node_modules', '.git', '.cache', '.vercel', '.netlify',
    '.railway', 'coverage', '.nyc_output', '.turbo', '.vscode',
    '.idea', '.rax', 'test', 'tests', '__tests__', '.playwright',
    '.husky', 'dist', '.next', '.output',
]);

const SKIP_EXTENSIONS = new Set(['.DS_Store', '.log', '.lock', '.backup']);
const SKIP_ENV_FILES = new Set(['.env.example', '.env.development', '.env.test']);

/**
 * Collect all project files from the native filesystem for Vercel deployment.
 * Uses electronAPI.fs to read files from the runtime's working directory.
 */
async function collectProjectFiles(): Promise<Record<string, string>> {
    const files: Record<string, string> = {};
    const api = getElectronAPI();
    const runtime = getRuntime();
    const workingDir = runtime.workingDirectory;

    if (!workingDir) {
        throw new Error('Working directory not set. Please open a project first.');
    }

    const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB per file
    const MAX_TOTAL_SIZE = 50 * 1024 * 1024; // 50MB total
    let totalSize = 0;

    async function readDir(absolutePath: string, relativePath: string = ''): Promise<void> {
        try {
            const entries = await api.fs.readdir(absolutePath, { recursive: false });

            for (const entry of entries) {
                const entryName = typeof entry === 'string' ? entry : entry.name;
                const entryIsDir = typeof entry === 'string' ? false : entry.isDirectory;
                const fullPath = `${absolutePath}/${entryName}`;
                const relPath = relativePath ? `${relativePath}/${entryName}` : entryName;

                if (entryIsDir) {
                    if (SKIP_DIRS.has(entryName)) continue;
                    await readDir(fullPath, relPath);
                } else {
                    // Skip by extension/name
                    if (SKIP_EXTENSIONS.has(entryName)) continue;
                    if (entryName.endsWith('.log') || entryName.endsWith('.lock') || entryName.endsWith('.backup')) continue;
                    if (entryName === '.gitignore' || entryName === '.npmrc') continue;
                    if (entryName.startsWith('.env') && SKIP_ENV_FILES.has(entryName)) continue;

                    try {
                        const content = await api.fs.readFile(fullPath, 'utf-8');
                        const contentStr = typeof content === 'string' ? content : new TextDecoder().decode(content);
                        const fileSize = new Blob([contentStr]).size;

                        if (fileSize > MAX_FILE_SIZE) continue;
                        if (totalSize + fileSize > MAX_TOTAL_SIZE) return;

                        totalSize += fileSize;
                        files[relPath] = contentStr;
                    } catch {
                        // Skip unreadable files (binary, permission errors, etc.)
                    }
                }
            }
        } catch {
            // Skip unreadable directories
        }
    }

    await readDir(workingDir);
    console.log(`[Vercel] Collected ${Object.keys(files).length} files (${(totalSize / 1024 / 1024).toFixed(2)}MB) from ${workingDir}`);
    return files;
}

export function VercelDeploymentDialog({ isOpen, onClose, projectName }: VercelDeploymentDialogProps) {
    const [step, setStep] = useState<DeploymentStep>('token-setup');
    const [accessToken, setAccessToken] = useState('');
    const [isSavingToken, setIsSavingToken] = useState(false);
    const [tokenError, setTokenError] = useState<string | null>(null);
    const [hasToken, setHasToken] = useState(false);

    const [deploymentUrl, setDeploymentUrl] = useState<string | null>(null);
    const [deploymentError, setDeploymentError] = useState<string | null>(null);
    const [statusMessage, setStatusMessage] = useState('');
    const [projectInfo, setProjectInfo] = useState<VercelProjectInfo | null>(null);

    // Check for existing token on mount
    useEffect(() => {
        if (isOpen && isElectron()) {
            checkToken();
        }
    }, [isOpen]);

    const checkToken = async () => {
        try {
            const api = getElectronAPI();
            const result = await api.vercel.getToken();

            if (result.hasToken) {
                setHasToken(true);
                setStep('ready');
            } else {
                setStep('token-setup');
            }
        } catch (err) {
            setStep('token-setup');
        }
    };

    const handleSaveToken = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!accessToken.trim()) return;

        setIsSavingToken(true);
        setTokenError(null);

        try {
            const api = getElectronAPI();
            await api.vercel.saveToken({ token: accessToken.trim() });
            setHasToken(true);
            setAccessToken('');
            setStep('ready');
            toast.success('Vercel token saved successfully');
        } catch (err: any) {
            setTokenError(err.message || 'Failed to save access token.');
        } finally {
            setIsSavingToken(false);
        }
    };

    const handleDeploy = async () => {
        setStep('building');
        setStatusMessage('Building project...');
        setDeploymentError(null);

        try {
            // Collect files
            setStatusMessage('Collecting project files...');
            const files = await collectProjectFiles();

            if (Object.keys(files).length === 0) {
                throw new Error('No files found to deploy. Make sure your project has files.');
            }

            setStep('deploying');
            setStatusMessage(`Deploying ${Object.keys(files).length} files to Vercel...`);

            const chatId = chatIdAtom.get();
            const api = getElectronAPI();

            const result = await api.vercel.deploy({
                projectName: projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-'),
                chatId: chatId || 'unknown',
                files,
            });

            setDeploymentUrl(result.url);
            setProjectInfo({
                projectId: result.projectId,
                projectName: projectName,
                deploymentUrl: result.url,
            });
            setStep('success');
            toast.success('Deployed to Vercel successfully!');
        } catch (err: any) {
            console.error('[Vercel] Deployment failed:', err);
            setDeploymentError(err.message || 'Deployment failed');
            setStep('error');
            toast.error('Vercel deployment failed');
        }
    };

    const handleDisconnect = async () => {
        try {
            const api = getElectronAPI();
            await api.vercel.removeToken();
            setHasToken(false);
            setStep('token-setup');
            setProjectInfo(null);
            setDeploymentUrl(null);
            toast.info('Disconnected from Vercel');
        } catch (err: any) {
            toast.error('Failed to disconnect');
        }
    };

    const handleClose = () => {
        // Reset transient state on close
        setDeploymentError(null);
        setStatusMessage('');
        onClose();
    };

    if (!isElectron()) {
        return null;
    }

    return (
        <Dialog.Root open={isOpen} onOpenChange={(open) => !open && handleClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[500]" />
                <Dialog.Content
                    className={classNames(
                        'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
                        'w-[480px] max-h-[85vh] overflow-y-auto',
                        'bg-rax-elements-background-depth-1',
                        'border border-rax-elements-borderColor',
                        'rounded-xl shadow-2xl z-[501]',
                        'focus:outline-none',
                    )}
                >
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-rax-elements-borderColor">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-black flex items-center justify-center">
                                <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M24 22.525H0l12-21.05 12 21.05z" />
                                </svg>
                            </div>
                            <div>
                                <Dialog.Title className="text-base font-semibold text-rax-elements-textPrimary">
                                    Deploy to Vercel
                                </Dialog.Title>
                                <p className="text-xs text-rax-elements-textSecondary">{projectName}</p>
                            </div>
                        </div>
                        <Dialog.Close className="p-1.5 rounded-lg hover:bg-rax-elements-background-depth-3 transition-colors">
                            <div className="i-ph:x text-lg text-rax-elements-textSecondary" />
                        </Dialog.Close>
                    </div>

                    {/* Content */}
                    <div className="p-6">
                        {/* Token Setup Step */}
                        {step === 'token-setup' && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="space-y-4"
                            >
                                <div className="p-4 rounded-lg bg-rax-elements-background-depth-3 border border-rax-elements-borderColor">
                                    <p className="text-sm text-rax-elements-textSecondary mb-3">
                                        To deploy your app to Vercel, you'll need an access token:
                                    </p>
                                    <ol className="list-decimal list-inside text-sm text-rax-elements-textSecondary space-y-1">
                                        <li>Sign up or log in to Vercel</li>
                                        <li>Go to Account Settings → Tokens</li>
                                        <li>Create a new token and paste it below</li>
                                    </ol>
                                    <div className="flex gap-2 mt-3">
                                        <button
                                            onClick={() => {
                                                const api = getElectronAPI();
                                                api.app.openExternal('https://vercel.com/signup');
                                            }}
                                            className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-rax-elements-borderColor text-rax-elements-textSecondary hover:bg-rax-elements-background-depth-2 transition-colors"
                                        >
                                            Sign Up
                                        </button>
                                        <button
                                            onClick={() => {
                                                const api = getElectronAPI();
                                                api.app.openExternal('https://vercel.com/account/tokens');
                                            }}
                                            className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-accent-500 text-white hover:bg-accent-600 transition-colors"
                                        >
                                            Open Token Settings
                                        </button>
                                    </div>
                                </div>

                                <form onSubmit={handleSaveToken} className="space-y-3">
                                    <div>
                                        <label className="block text-sm font-medium text-rax-elements-textPrimary mb-1">
                                            Vercel Access Token
                                        </label>
                                        <input
                                            type="password"
                                            placeholder="Enter your Vercel access token"
                                            value={accessToken}
                                            onChange={(e) => setAccessToken(e.target.value)}
                                            disabled={isSavingToken}
                                            className={classNames(
                                                'w-full px-3 py-2 rounded-lg text-sm',
                                                'bg-rax-elements-background-depth-3',
                                                'border border-rax-elements-borderColor',
                                                'text-rax-elements-textPrimary',
                                                'placeholder:text-rax-elements-textTertiary',
                                                'focus:outline-none focus:ring-2 focus:ring-accent-500/50',
                                                'disabled:opacity-50',
                                            )}
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={!accessToken.trim() || isSavingToken}
                                        className={classNames(
                                            'w-full px-4 py-2 rounded-lg text-sm font-medium',
                                            'bg-accent-500 text-white',
                                            'hover:bg-accent-600 transition-colors',
                                            'disabled:opacity-50 disabled:cursor-not-allowed',
                                            'flex items-center justify-center gap-2',
                                        )}
                                    >
                                        {isSavingToken ? (
                                            <>
                                                <div className="i-svg-spinners:90-ring-with-bg text-sm" />
                                                Validating Token...
                                            </>
                                        ) : (
                                            'Save Access Token'
                                        )}
                                    </button>
                                </form>

                                {tokenError && (
                                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
                                        <p className="text-sm text-red-400">{tokenError}</p>
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {/* Ready to Deploy Step */}
                        {step === 'ready' && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="space-y-4"
                            >
                                <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/20 flex items-center gap-3">
                                    <div className="i-ph:check-circle-fill text-green-400 text-lg flex-shrink-0" />
                                    <p className="text-sm text-green-300">Connected to Vercel</p>
                                </div>

                                <div className="p-4 rounded-lg bg-rax-elements-background-depth-3 border border-rax-elements-borderColor">
                                    <p className="text-sm text-rax-elements-textSecondary mb-2">
                                        Ready to deploy <strong className="text-rax-elements-textPrimary">{projectName}</strong> to Vercel.
                                    </p>
                                    <p className="text-xs text-rax-elements-textTertiary">
                                        Your project files will be collected and deployed directly to Vercel's infrastructure.
                                    </p>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        onClick={handleDeploy}
                                        className={classNames(
                                            'flex-1 px-4 py-2.5 rounded-lg text-sm font-medium',
                                            'bg-accent-500 text-white',
                                            'hover:bg-accent-600 transition-colors',
                                            'flex items-center justify-center gap-2',
                                        )}
                                    >
                                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                            <path d="M24 22.525H0l12-21.05 12 21.05z" />
                                        </svg>
                                        Deploy to Vercel
                                    </button>
                                    <button
                                        onClick={handleDisconnect}
                                        className="px-3 py-2.5 rounded-lg text-sm text-rax-elements-textSecondary border border-rax-elements-borderColor hover:bg-rax-elements-background-depth-3 transition-colors"
                                    >
                                        Disconnect
                                    </button>
                                </div>
                            </motion.div>
                        )}

                        {/* Building / Deploying Step */}
                        {(step === 'building' || step === 'deploying') && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="space-y-4"
                            >
                                <div className="flex flex-col items-center py-8 gap-4">
                                    <div className="i-svg-spinners:90-ring-with-bg text-3xl text-accent-500" />
                                    <p className="text-sm text-rax-elements-textPrimary">{statusMessage}</p>
                                    <div className="flex gap-4 text-xs text-rax-elements-textTertiary">
                                        <span className={step === 'building' ? 'text-accent-500 font-medium' : step === 'deploying' ? 'text-green-400' : ''}>
                                            {step === 'building' ? '● Building' : '✓ Built'}
                                        </span>
                                        <span className={step === 'deploying' ? 'text-accent-500 font-medium' : ''}>
                                            {step === 'deploying' ? '● Deploying' : '○ Deploy'}
                                        </span>
                                    </div>
                                </div>
                            </motion.div>
                        )}

                        {/* Success Step */}
                        {step === 'success' && deploymentUrl && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="space-y-4"
                            >
                                <div className="flex flex-col items-center py-4 gap-3">
                                    <div className="w-12 h-12 rounded-full bg-green-500/10 flex items-center justify-center">
                                        <div className="i-ph:check-circle-fill text-2xl text-green-400" />
                                    </div>
                                    <p className="text-base font-medium text-rax-elements-textPrimary">Deployed successfully!</p>
                                </div>

                                <div className="p-4 rounded-lg bg-rax-elements-background-depth-3 border border-rax-elements-borderColor">
                                    <p className="text-xs text-rax-elements-textTertiary mb-1">Live URL</p>
                                    <div className="flex items-center gap-2">
                                        <code className="flex-1 text-sm text-accent-500 break-all">{deploymentUrl}</code>
                                        <button
                                            onClick={() => {
                                                navigator.clipboard.writeText(deploymentUrl);
                                                toast.success('URL copied to clipboard');
                                            }}
                                            className="p-1.5 rounded-md hover:bg-rax-elements-background-depth-2 transition-colors flex-shrink-0"
                                            title="Copy URL"
                                        >
                                            <div className="i-ph:copy text-sm text-rax-elements-textSecondary" />
                                        </button>
                                    </div>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        onClick={() => {
                                            const api = getElectronAPI();
                                            api.app.openExternal(deploymentUrl);
                                        }}
                                        className={classNames(
                                            'flex-1 px-4 py-2.5 rounded-lg text-sm font-medium',
                                            'bg-accent-500 text-white',
                                            'hover:bg-accent-600 transition-colors',
                                            'flex items-center justify-center gap-2',
                                        )}
                                    >
                                        <div className="i-ph:arrow-square-out text-sm" />
                                        Open in Browser
                                    </button>
                                    <button
                                        onClick={handleClose}
                                        className="px-4 py-2.5 rounded-lg text-sm text-rax-elements-textSecondary border border-rax-elements-borderColor hover:bg-rax-elements-background-depth-3 transition-colors"
                                    >
                                        Done
                                    </button>
                                </div>
                            </motion.div>
                        )}

                        {/* Error Step */}
                        {step === 'error' && (
                            <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="space-y-4"
                            >
                                <div className="flex flex-col items-center py-4 gap-3">
                                    <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center">
                                        <div className="i-ph:x-circle-fill text-2xl text-red-400" />
                                    </div>
                                    <p className="text-base font-medium text-rax-elements-textPrimary">Deployment Failed</p>
                                </div>

                                <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/20">
                                    <p className="text-sm text-red-400">{deploymentError}</p>
                                </div>

                                <div className="flex gap-2">
                                    <button
                                        onClick={() => {
                                            setStep('ready');
                                            setDeploymentError(null);
                                        }}
                                        className={classNames(
                                            'flex-1 px-4 py-2.5 rounded-lg text-sm font-medium',
                                            'bg-accent-500 text-white',
                                            'hover:bg-accent-600 transition-colors',
                                        )}
                                    >
                                        Try Again
                                    </button>
                                    <button
                                        onClick={handleClose}
                                        className="px-4 py-2.5 rounded-lg text-sm text-rax-elements-textSecondary border border-rax-elements-borderColor hover:bg-rax-elements-background-depth-3 transition-colors"
                                    >
                                        Close
                                    </button>
                                </div>
                            </motion.div>
                        )}
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
