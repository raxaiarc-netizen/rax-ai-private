/**
 * Client-side API for chat operations
 * Uses Supabase cookie-based authentication
 */
import type { Message } from 'ai';
import { getSupabaseBrowserClient } from '~/lib/supabase/client';

export interface ChatListItem {
  id: string;
  title: string | null;
  created_at: number;
  updated_at: number;
  message_count: number;
  last_message?: string | null; // Last message content (truncated)
  deployment_url?: string | null; // Vercel deployment URL if deployed
}

export interface Chat {
  id: string;
  user_id: string;
  title: string | null;
  messages: Message[];
  metadata: any;
  project_id?: string | null;
  created_at: number;
  updated_at: number;
}

export class ChatAPI {
  /**
   * Detect if running in Electron environment
   */
  private static isElectron(): boolean {
    return typeof window !== 'undefined' && !!(window as any).electronAPI?.storage;
  }

  /**
   * Get current user ID from Supabase session
   */
  private static async getCurrentUserId(): Promise<string> {
    const supabase = getSupabaseBrowserClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session?.user?.id) {
      throw new Error('User not authenticated');
    }

    return session.user.id;
  }

  /**
   * Make authenticated requests using Supabase cookies
   * Cookies are sent automatically with fetch requests
   */
  private static async fetchWithAuth(url: string, options: RequestInit = {}) {
    try {
      const response = await fetch(url, {
        ...options,
        credentials: 'include', // Include cookies in the request
        headers: {
          ...options.headers,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Request failed' }));
        
        // Handle specific error codes
        if (response.status === 413) {
          throw new Error('Chat is too large. Please start a new conversation.');
        }
        if (response.status === 503) {
          console.warn('Chat persistence not configured:', error.hint);
          throw new Error(error.error || 'Chat sync unavailable');
        }
        
        throw new Error(error.error || 'Request failed');
      }

      return response.json();
    } catch (error: any) {
      // Handle network errors
      if (error.name === 'TypeError' && error.message === 'Failed to fetch') {
        throw new Error('Network error: Unable to reach server. Please check your connection.');
      }
      throw error;
    }
  }

  /**
   * List all chats for the current user
   */
  static async listChats(limit: number = 100, offset: number = 0): Promise<{
    chats: ChatListItem[];
    totalCount: number;
  }> {
    if (this.isElectron()) {
      // Use local storage via IPC
      const userId = await this.getCurrentUserId();
      const result = await (window as any).electronAPI.storage.listChats(userId, limit, offset);

      // Convert timestamps from ISO strings to numbers for consistency
      return {
        chats: result.chats.map((chat: any) => ({
          ...chat,
          created_at: typeof chat.created_at === 'string' ? new Date(chat.created_at).getTime() : chat.created_at,
          updated_at: typeof chat.updated_at === 'string' ? new Date(chat.updated_at).getTime() : chat.updated_at,
        })),
        totalCount: result.totalCount,
      };
    }

    return this.fetchWithAuth(`/api/chats/list?limit=${limit}&offset=${offset}`);
  }

  /**
   * Get a specific chat by ID
   */
  static async getChat(chatId: string): Promise<Chat> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const chat = await (window as any).electronAPI.storage.getChat(chatId, userId);

      if (!chat) {
        throw new Error('Chat not found');
      }

      // Convert timestamps for consistency
      return {
        ...chat,
        created_at: typeof chat.created_at === 'string' ? new Date(chat.created_at).getTime() : chat.created_at,
        updated_at: typeof chat.updated_at === 'string' ? new Date(chat.updated_at).getTime() : chat.updated_at,
      };
    }

    const data = await this.fetchWithAuth(`/api/chats/get/${chatId}`);
    return data.chat;
  }

  /**
   * Alias for getChat for backward compatibility
   */
  static async getChatById(chatId: string): Promise<Chat> {
    return this.getChat(chatId);
  }

  /**
   * Create a new chat
   */
  static async createChat(messages: Message[], title?: string, metadata?: any, chatId?: string): Promise<Chat> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const now = new Date().toISOString();

      // Use provided chatId or generate a new one
      const newChatId = chatId || crypto.randomUUID();

      // IMPORTANT: Check if a chat with this ID already exists (e.g., from project import)
      // If it does, preserve its project_id to maintain the link to imported projects
      let preservedProjectId: string | null = null;

      if (chatId) {
        try {
          const existingChat = await (window as any).electronAPI.storage.getChat(chatId, userId);
          if (existingChat?.project_id) {
            console.log('[ChatAPI] Preserving project_id from existing chat:', existingChat.project_id);
            preservedProjectId = existingChat.project_id;
          }
        } catch (error) {
          console.warn('[ChatAPI] Could not check for existing chat:', error);
          // Continue with normal chat creation
        }
      }

      const chat = {
        id: newChatId,
        user_id: userId,
        title: title || null,
        messages,
        metadata: metadata || {},
        project_id: preservedProjectId,
        created_at: now,
        updated_at: now,
      };

      await (window as any).electronAPI.storage.saveChat(chat);

      // Return with numeric timestamps
      return {
        ...chat,
        created_at: new Date(now).getTime(),
        updated_at: new Date(now).getTime(),
      };
    }

    const data = await this.fetchWithAuth('/api/chats/save', {
      method: 'POST',
      body: JSON.stringify({ chatId, messages, title, metadata }),
    });
    // Return full chat object
    return {
      id: data.chatId,
      user_id: '', // Will be filled by server
      title: title || null,
      messages,
      metadata,
      created_at: Date.now(),
      updated_at: Date.now(),
    };
  }

  /**
   * Update an existing chat
   */
  static async updateChat(
    chatId: string,
    messages?: Message[],
    title?: string,
    metadata?: any,
  ): Promise<void> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const chat = await (window as any).electronAPI.storage.getChat(chatId, userId);

      if (!chat) {
        throw new Error('Chat not found');
      }

      // Apply updates
      const updated = {
        ...chat,
        ...(messages !== undefined && { messages }),
        ...(title !== undefined && { title }),
        ...(metadata !== undefined && { metadata }),
        updated_at: new Date().toISOString(),
      };

      await (window as any).electronAPI.storage.saveChat(updated);
      return;
    }

    await this.fetchWithAuth('/api/chats/save', {
      method: 'POST',
      body: JSON.stringify({ id: chatId, messages, title, metadata }),
    });
  }

  /**
   * Delete a chat
   */
  static async deleteChat(chatId: string): Promise<void> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      await (window as any).electronAPI.storage.deleteChat(chatId, userId);
      return;
    }

    await this.fetchWithAuth(`/api/chats/delete/${chatId}`, {
      method: 'DELETE',
    });
  }

  /**
   * Link a project to a chat
   */
  static async linkProjectToChat(chatId: string, projectId: string): Promise<void> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const chat = await (window as any).electronAPI.storage.getChat(chatId, userId);

      if (!chat) {
        throw new Error('Chat not found');
      }

      chat.project_id = projectId;
      chat.updated_at = new Date().toISOString();

      await (window as any).electronAPI.storage.saveChat(chat);
      return;
    }

    await this.fetchWithAuth('/api/chats/link-project', {
      method: 'POST',
      body: JSON.stringify({ chatId, projectId }),
    });
  }

  /**
   * Check if user is authenticated (uses Supabase session)
   */
  static async isAuthenticated(): Promise<boolean> {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();
      return !!session;
    } catch {
      return false;
    }
  }
}

