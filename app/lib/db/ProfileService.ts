/**
 * Profile Service - handles user profile operations
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface UserProfile {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_public: boolean;
  social_links: {
    github?: string;
    twitter?: string;
    website?: string;
    linkedin?: string;
  };
  preferences: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface ProfileStats {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_public: boolean;
  social_links: Record<string, any>;
  created_at: string;
  project_count: number;
  component_count: number;
  saved_count: number;
  total_score: number;
}

export interface ProfileWithContent extends ProfileStats {
  projects?: any[];
  components?: any[];
  saved_components?: any[];
}

export class ProfileService {
  constructor(private supabase: SupabaseClient) {}

  /**
   * Get profile by username (respects privacy settings)
   */
  async getProfileByUsername(username: string): Promise<ProfileStats | null> {
    const { data, error } = await this.supabase
      .from('profile_stats')
      .select('*')
      .eq('username', username)
      .single();

    if (error) {
      console.error('Error fetching profile:', error);
      return null;
    }

    return data as ProfileStats;
  }

  /**
   * Get profile with content (projects/components) - respects privacy
   */
  async getProfileWithContent(
    username: string, 
    viewerId?: string,
    options?: {
      componentsPage?: number;
      componentsLimit?: number;
      projectsPage?: number;
      projectsLimit?: number;
    }
  ): Promise<ProfileWithContent | null> {
    // Get basic profile stats
    const profile = await this.getProfileByUsername(username);
    
    if (!profile) {
      return null;
    }

    // If profile is private and viewer is not the owner, return limited info
    const isOwner = viewerId === profile.id;
    if (!profile.is_public && !isOwner) {
      return profile;
    }

    // Pagination defaults
    const componentsPage = options?.componentsPage || 1;
    const componentsLimit = options?.componentsLimit || 20;
    const componentsOffset = (componentsPage - 1) * componentsLimit;

    // Use optimized view that includes category info (eliminates N+1 queries)
    const { data: components } = await this.supabase
      .from('components_with_details')
      .select('*')
      .eq('creator_id', profile.id)
      .order('created_at', { ascending: false })
      .range(componentsOffset, componentsOffset + componentsLimit - 1);

    // Components already include category from the optimized view - no additional queries needed!
    const componentsWithCategories = components || [];

    // Pagination for projects
    const projectsPage = options?.projectsPage || 1;
    const projectsLimit = options?.projectsLimit || 20;
    const projectsOffset = (projectsPage - 1) * projectsLimit;

    // Fetch user's projects (only if public or owner)
    const { data: projects } = await this.supabase
      .from('projects')
      .select('id, name, description, framework, template, created_at, updated_at')
      .eq('user_id', profile.id)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .range(projectsOffset, projectsOffset + projectsLimit - 1);

    // Fetch user's saved components using optimized query (eliminates N+1 queries)
    const { data: savedComponents } = await this.supabase
      .from('saved_components')
      .select('id, created_at, component_id')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(20);

    // Fetch all component IDs at once, then get components with details from optimized view
    let savedComponentsFormatted: any[] = [];
    if (savedComponents && savedComponents.length > 0) {
      const componentIds = savedComponents
        .map((sc: any) => sc.component_id)
        .filter(Boolean);

      if (componentIds.length > 0) {
        // Single query to get all components with creator and category info (no N+1!)
        const { data: componentsData } = await this.supabase
          .from('components_with_details')
          .select('*')
          .in('id', componentIds);

        // Map components back to saved components
        const componentsMap = new Map(
          (componentsData || []).map((c: any) => [c.id, c])
        );

        savedComponentsFormatted = savedComponents
          .map((sc: any) => {
            const component = componentsMap.get(sc.component_id);
            if (!component) return null;
            
            return {
              ...component,
              saved_at: sc.created_at,
            };
          })
          .filter(Boolean);
      }
    }

    return {
      ...profile,
      components: componentsWithCategories,
      projects: projects || [],
      saved_components: savedComponentsFormatted,
    };
  }

  /**
   * Update user profile
   */
  async updateProfile(
    userId: string,
    updates: Partial<Pick<UserProfile, 'display_name' | 'bio' | 'avatar_url' | 'is_public' | 'social_links'>>
  ): Promise<UserProfile | null> {
    const { data, error } = await this.supabase
      .from('user_profiles')
      .update(updates)
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      console.error('Error updating profile:', error);
      throw error;
    }

    return data as UserProfile;
  }

  /**
   * Update username (with validation)
   */
  async updateUsername(userId: string, newUsername: string): Promise<{ success: boolean; error?: string }> {
    // Validate username format
    const { data: isValid } = await this.supabase.rpc('validate_username', {
      username_input: newUsername,
    });

    if (!isValid) {
      return { success: false, error: 'Invalid username format' };
    }

    // Check availability
    const { data: isAvailable } = await this.supabase.rpc('is_username_available', {
      username_input: newUsername,
      user_id_input: userId,
    });

    if (!isAvailable) {
      return { success: false, error: 'Username is already taken' };
    }

    // Update username
    const { error } = await this.supabase
      .from('user_profiles')
      .update({ username: newUsername })
      .eq('id', userId);

    if (error) {
      console.error('Error updating username:', error);
      return { success: false, error: 'Failed to update username' };
    }

    return { success: true };
  }

  /**
   * Check if username is available
   */
  async isUsernameAvailable(username: string, currentUserId?: string): Promise<boolean> {
    const { data } = await this.supabase.rpc('is_username_available', {
      username_input: username,
      user_id_input: currentUserId || '00000000-0000-0000-0000-000000000000',
    });

    return data === true;
  }

  /**
   * Get current user's profile
   */
  async getCurrentUserProfile(): Promise<UserProfile | null> {
    const {
      data: { user },
    } = await this.supabase.auth.getUser();

    if (!user) {
      return null;
    }

    const { data, error } = await this.supabase
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (error) {
      console.error('Error fetching current user profile:', error);
      return null;
    }

    return data as UserProfile;
  }

  /**
   * Save a component to user's profile
   */
  async saveComponent(componentId: string): Promise<{ success: boolean; error?: string }> {
    const { data, error } = await this.supabase.rpc('save_component', {
      component_id_input: componentId,
    });

    if (error) {
      console.error('Error saving component:', error);
      return { success: false, error: error.message };
    }

    return { success: true };
  }

  /**
   * Unsave a component from user's profile
   */
  async unsaveComponent(componentId: string): Promise<{ success: boolean; error?: string }> {
    const { data, error } = await this.supabase.rpc('unsave_component', {
      component_id_input: componentId,
    });

    if (error) {
      console.error('Error unsaving component:', error);
      return { success: false, error: error.message };
    }

    return { success: true };
  }

  /**
   * Check if a component is saved by the current user
   */
  async isComponentSaved(componentId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('is_component_saved', {
      component_id_input: componentId,
    });

    if (error) {
      console.error('Error checking if component is saved:', error);
      return false;
    }

    return data === true;
  }
}

