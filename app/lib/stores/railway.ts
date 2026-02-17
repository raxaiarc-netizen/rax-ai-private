import { atom } from 'nanostores';
import type { RailwayConnection } from '~/types/railway';
import { createRailwayClient } from '~/lib/services/railwayService';
import { logStore } from './logs';
import { toast } from 'react-toastify';

// Auto-connect using environment variable
const envToken = import.meta.env?.VITE_RAILWAY_API_TOKEN;

// Initialize with stored connection or defaults
const storedConnection = typeof window !== 'undefined' ? localStorage.getItem('railway_connection') : null;
let initialConnection: RailwayConnection;

if (storedConnection) {
  try {
    const parsed = JSON.parse(storedConnection);

    // If we have a stored connection but no user and no token, clear it and use env token
    if (!parsed.user && !parsed.token && envToken) {
      console.log('Railway store: Clearing incomplete saved connection, using env token');

      if (typeof window !== 'undefined') {
        localStorage.removeItem('railway_connection');
      }

      initialConnection = {
        user: null,
        token: envToken,
        stats: undefined,
      };
    } else {
      initialConnection = parsed;
    }
  } catch (error) {
    console.error('Error parsing saved Railway connection:', error);
    initialConnection = {
      user: null,
      token: envToken || '',
      stats: undefined,
    };
  }
} else {
  initialConnection = {
    user: null,
    token: envToken || '',
    stats: undefined,
  };
}

export const railwayConnection = atom<RailwayConnection>(initialConnection);
export const isConnecting = atom<boolean>(false);
export const isFetchingStats = atom<boolean>(false);

export const updateRailwayConnection = (updates: Partial<RailwayConnection>) => {
  const currentState = railwayConnection.get();
  const newState = { ...currentState, ...updates };
  railwayConnection.set(newState);

  // Persist to localStorage
  if (typeof window !== 'undefined') {
    localStorage.setItem('railway_connection', JSON.stringify(newState));
  }
};

// Auto-connect using environment token
export async function autoConnectRailway() {
  console.log('autoConnectRailway called, envToken exists:', !!envToken);

  if (!envToken) {
    console.error('No Railway token found in environment');
    return { success: false, error: 'No Railway token found in environment' };
  }

  try {
    console.log('Setting isConnecting to true');
    isConnecting.set(true);

    // Test the connection by getting current user
    console.log('Making API call to Railway');
    const client = createRailwayClient(envToken);
    const userData = await client.getCurrentUser();

    console.log('Railway API response userData:', userData);

    // Update connection
    console.log('Updating Railway connection');
    updateRailwayConnection({
      user: userData,
      token: envToken,
    });

    logStore.logInfo('Auto-connected to Railway', {
      type: 'system',
      message: `Auto-connected to Railway as ${userData.name}`,
    });

    // Fetch stats
    console.log('Fetching Railway stats');
    await fetchRailwayStats(envToken);

    console.log('Railway auto-connection successful');

    return { success: true };
  } catch (error) {
    console.error('Failed to auto-connect to Railway:', error);
    logStore.logError(`Railway auto-connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`, {
      type: 'system',
      message: 'Railway auto-connection failed',
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  } finally {
    console.log('Setting isConnecting to false');
    isConnecting.set(false);
  }
}

export function initializeRailwayConnection() {
  // Auto-connect using environment variable if available
  const envToken = import.meta.env?.VITE_RAILWAY_API_TOKEN;

  if (envToken && !railwayConnection.get().token) {
    updateRailwayConnection({ token: envToken });
    fetchRailwayStats(envToken).catch(console.error);
  }
}

export const fetchRailwayStatsViaAPI = fetchRailwayStats;

export async function fetchRailwayStats(token: string) {
  try {
    isFetchingStats.set(true);

    const client = createRailwayClient(token);

    // Fetch user's projects
    const projects = await client.listProjects();

    // Fetch services for each project (optional, can be slow for many projects)
    // For now, just store the projects
    const currentState = railwayConnection.get();
    updateRailwayConnection({
      ...currentState,
      stats: {
        projects,
        totalProjects: projects.length,
      },
    });
  } catch (error) {
    console.error('Railway API Error:', error);
    logStore.logError('Failed to fetch Railway stats', { error });
    toast.error('Failed to fetch Railway statistics');
  } finally {
    isFetchingStats.set(false);
  }
}
