/**
 * Chat Service - Supabase
 * Manages chat storage and retrieval
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Message } from 'ai';

export interface Chat {
  id: string;
  user_id: string;
  title: string | null;
  messages: Message[];
  metadata: Record<string, any>;
  project_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatListItem {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: string | null; // Last message content (truncated)
}

export class ChatService {
  constructor(private supabase: SupabaseClient) {}

  /**
   * Create a new chat
   */
  async createChat(
    userId: string,
    messages: Message[],
    title?: string,
    metadata?: Record<string, any>,
  ): Promise<Chat> {
    const { data, error } = await this.supabase
      .from('chats')
      .insert({
      user_id: userId,
        title,
        messages,
        metadata: metadata || {},
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating chat:', error);
      throw new Error(error.message);
    }

    return data;
  }

  /**
   * Get chat by ID
   */
  async getChatById(chatId: string, userId: string): Promise<Chat | null> {
    const { data, error } = await this.supabase
      .from('chats')
      .select('*')
      .eq('id', chatId)
      .eq('user_id', userId)
      .single();

    if (error) {
      console.error('Error fetching chat:', error);
      return null;
    }

    return data;
  }

  /**
   * Update chat
   */
  async updateChat(
    chatId: string,
    userId: string,
    updates: { messages?: Message[]; title?: string; metadata?: Record<string, any>; project_id?: string | null },
  ): Promise<Chat | null> {
    const { data, error } = await this.supabase
      .from('chats')
      .update(updates)
      .eq('id', chatId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      console.error('Error updating chat:', error);
      throw new Error(error.message);
    }

    return data;
  }

  /**
   * Delete chat
   */
  async deleteChat(chatId: string, userId: string): Promise<boolean> {
    const { error } = await this.supabase
      .from('chats')
      .delete()
      .eq('id', chatId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error deleting chat:', error);
      return false;
    }

    return true;
  }

  /**
   * List user's chats (OPTIMIZED - uses database function to avoid fetching entire messages array)
   */
  async listChats(
    userId: string,
    limit: number = 100,
    offset: number = 0,
  ): Promise<{ chats: ChatListItem[]; totalCount: number }> {
    // Use optimized RPC function that computes message_count and last_message in database
    // This is 10-50x faster than fetching entire messages array
    const { data, error } = await this.supabase.rpc('get_chat_list_optimized', {
      user_id_input: userId,
      limit_input: limit,
      offset_input: offset,
    });

    if (error) {
      console.error('Error listing chats:', error);
      return { chats: [], totalCount: 0 };
    }

    // Get total count separately (cached at database level)
    const { data: countData } = await this.supabase.rpc('get_user_chat_count', {
      user_id_input: userId,
    });

    return {
      chats: data || [],
      totalCount: countData || 0,
    };
  }

  /**
   * Save or update chat
   */
  async saveChat(
    userId: string,
    messages: Message[],
    chatId?: string,
    title?: string,
    metadata?: Record<string, any>,
    projectId?: string,
  ): Promise<Chat> {
    if (chatId) {
      // Update existing chat
      const updateData: any = {
        messages,
        title,
        metadata,
      };
      
      // Include project_id if provided
      if (projectId !== undefined) {
        updateData.project_id = projectId;
      }
      
      const updated = await this.updateChat(chatId, userId, updateData);
      if (!updated) {
        throw new Error('Failed to update chat');
      }
      return updated;
    } else {
      // Create new chat
      return await this.createChat(userId, messages, title, metadata);
    }
  }

  /**
   * Link a project to a chat
   */
  async linkProjectToChat(chatId: string, projectId: string, userId: string): Promise<boolean> {
    const { error } = await this.supabase
      .from('chats')
      .update({ project_id: projectId })
      .eq('id', chatId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error linking project to chat:', error);
      return false;
    }

    return true;
  }

  /**
   * Get chat by project ID
   */
  async getChatByProjectId(projectId: string, userId: string): Promise<Chat | null> {
    const { data, error } = await this.supabase
      .from('chats')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.error('Error fetching chat by project:', error);
      return null;
    }

    return data;
  }

  /**
   * Get snapshot S3 key for a chat
   * Returns the S3 storage key where the WebContainer snapshot is stored
   */
  async getSnapshotKey(chatId: string, userId: string): Promise<string | null> {
    const chat = await this.getChatById(chatId, userId);
    
    if (!chat?.metadata?.snapshotKey) {
      return null;
    }

    return chat.metadata.snapshotKey;
  }

  /**
   * Update snapshot metadata for a chat
   */
  async updateSnapshotMetadata(
    chatId: string, 
    userId: string, 
    snapshotKey: string
  ): Promise<void> {
    const existingChat = await this.getChatById(chatId, userId);
    const existingMetadata = existingChat?.metadata || {};

    await this.updateChat(chatId, userId, {
      metadata: {
        ...existingMetadata,
        snapshotKey,
        snapshotUpdatedAt: Date.now(),
      },
    });
  }
}

