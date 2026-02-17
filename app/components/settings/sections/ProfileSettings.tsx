import { useState, useEffect } from 'react';
import { classNames } from '~/utils/classNames';
import { toast } from 'react-toastify';
import { getSupabaseBrowserClient } from '~/lib/supabase/client';
import { ProfileService, type UserProfile } from '~/lib/db/ProfileService';
import { validateUsername } from '~/utils/usernameGenerator';

interface User {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
}

interface ProfileSettingsProps {
  user: User;
}

export function ProfileSettings({ user }: ProfileSettingsProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [github, setGithub] = useState('');
  const [twitter, setTwitter] = useState('');
  const [website, setWebsite] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);

  const supabase = getSupabaseBrowserClient();
  const profileService = new ProfileService(supabase);

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      setLoading(true);
      const profileData = await profileService.getCurrentUserProfile();
      if (profileData) {
        setProfile(profileData);
        setUsername(profileData.username);
        setDisplayName(profileData.display_name || '');
        setBio(profileData.bio || '');
        setIsPublic(profileData.is_public);
        setGithub(profileData.social_links?.github || '');
        setTwitter(profileData.social_links?.twitter || '');
        setWebsite(profileData.social_links?.website || '');
      }
    } catch (error) {
      console.error('Failed to load profile:', error);
      toast.error('Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  const handleUsernameChange = async (newUsername: string) => {
    setUsername(newUsername);
    
    // Validate format
    const validation = validateUsername(newUsername);
    if (!validation.valid) {
      setUsernameError(validation.error || null);
      return;
    }

    // Check if username is same as current
    if (newUsername === profile?.username) {
      setUsernameError(null);
      return;
    }

    // Check availability
    const available = await profileService.isUsernameAvailable(newUsername, user.id);
    if (!available) {
      setUsernameError('Username is already taken');
    } else {
      setUsernameError(null);
    }
  };

  const handleUpdateProfile = async () => {
    if (!profile) return;

    try {
      setSaving(true);

      // Update profile info
      await profileService.updateProfile(user.id, {
        display_name: displayName || null,
        bio: bio || null,
        is_public: isPublic,
        social_links: {
          github: github || undefined,
          twitter: twitter || undefined,
          website: website || undefined,
        },
      });

      // Update username if changed
      if (username !== profile.username && !usernameError) {
        const result = await profileService.updateUsername(user.id, username);
        if (!result.success) {
          toast.error(result.error || 'Failed to update username');
          return;
        }
      }

      toast.success('Profile updated successfully');
      await loadProfile(); // Reload to get fresh data
    } catch (error: any) {
      console.error('Failed to update profile:', error);
      toast.error(error.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    try {
      // In real app, call API to delete account
      toast.success('Account deletion initiated');
      setShowDeleteConfirm(false);
    } catch (error) {
      toast.error('Failed to delete account');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <span className="i-ph:spinner-gap w-8 h-8 text-gray-400 animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-400">Failed to load profile</p>
      </div>
    );
  }

  const initials = (profile.display_name || profile.username)
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="space-y-8 max-w-2xl pb-8">
      {/* Avatar Section */}
      <div>
        <h3 className="text-sm font-medium text-gray-300 mb-2">Your Avatar</h3>
        <p className="text-sm text-gray-400 mb-4">
          Your avatar is either fetched from your linked identity provider or automatically generated based on your
          account.
        </p>
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-lg bg-gradient-to-br from-accent-400 to-accent-600 p-0.5">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt="Avatar" className="w-full h-full rounded-lg object-cover" />
            ) : (
              <div className="w-full h-full rounded-lg bg-gray-800 flex items-center justify-center text-xl font-semibold text-white">
                {initials}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Username */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Username</label>
        <p className="text-sm text-gray-400 mb-2">
          Your profile will be available at: /profile/{username}
        </p>
        <input
          type="text"
          value={username}
          onChange={(e) => handleUsernameChange(e.target.value)}
          className={classNames(
            'w-full px-4 py-2.5 rounded-lg',
            'bg-[#0f0f0f] border',
            usernameError ? 'border-red-500' : 'border-gray-700',
            'text-white text-sm',
            'focus:outline-none focus:ring-2',
            usernameError ? 'focus:ring-red-500/50' : 'focus:ring-blue-500/50',
            'transition-all',
          )}
          placeholder="your_username"
        />
        {usernameError && (
          <p className="text-sm text-red-400 mt-2">{usernameError}</p>
        )}
      </div>

      {/* Email (Read-only) */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Email</label>
        <p className="text-sm text-gray-400 mb-2">Your email address associated with your account.</p>
        <div
          className={classNames(
            'w-full px-4 py-2.5 rounded-lg',
            'bg-[#0a0a0a] border border-gray-800',
            'text-gray-500 text-sm',
          )}
        >
          {user.email}
        </div>
      </div>

      {/* Display Name */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Display Name</label>
        <p className="text-sm text-gray-400 mb-2">Your full name, as visible to others.</p>
        <input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className={classNames(
            'w-full px-4 py-2.5 rounded-lg',
            'bg-[#0f0f0f] border border-gray-700',
            'text-white text-sm',
            'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500',
            'transition-all',
          )}
          placeholder="Your display name"
        />
      </div>

      {/* Bio */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Bio</label>
        <p className="text-sm text-gray-400 mb-2">A short description of yourself or your work.</p>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={3}
          maxLength={500}
          className={classNames(
            'w-full px-4 py-2.5 rounded-lg',
            'bg-[#0f0f0f] border border-gray-700',
            'text-white text-sm',
            'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500',
            'transition-all resize-none',
          )}
          placeholder="Tell us about yourself"
        />
        <p className="text-sm text-gray-500 mt-1">{bio.length} / 500 characters</p>
      </div>

      {/* Privacy */}
      <div className="border-t border-gray-800 pt-6">
        <h3 className="text-sm font-medium text-gray-300 mb-3">Privacy</h3>
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            id="isPublic"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="mt-1 w-4 h-4 rounded bg-[#0f0f0f] border-gray-700 text-blue-500 focus:ring-2 focus:ring-blue-500/50"
          />
          <div>
            <label htmlFor="isPublic" className="block text-sm font-medium text-gray-300 cursor-pointer">
              Public Profile
            </label>
            <p className="text-sm text-gray-400 mt-1">
              When enabled, anyone can view your profile, projects, and components. When disabled, only your profile
              picture, username, and bio are visible.
            </p>
          </div>
        </div>
      </div>

      {/* Social Links */}
      <div className="border-t border-gray-800 pt-6">
        <h3 className="text-sm font-medium text-gray-300 mb-4">Social Links</h3>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">GitHub</label>
            <input
              type="url"
              value={github}
              onChange={(e) => setGithub(e.target.value)}
              className={classNames(
                'w-full px-4 py-2.5 rounded-lg',
                'bg-[#0f0f0f] border border-gray-700',
                'text-white text-sm',
                'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500',
                'transition-all',
              )}
              placeholder="https://github.com/username"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Twitter / X</label>
            <input
              type="url"
              value={twitter}
              onChange={(e) => setTwitter(e.target.value)}
              className={classNames(
                'w-full px-4 py-2.5 rounded-lg',
                'bg-[#0f0f0f] border border-gray-700',
                'text-white text-sm',
                'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500',
                'transition-all',
              )}
              placeholder="https://twitter.com/username"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Website</label>
            <input
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              className={classNames(
                'w-full px-4 py-2.5 rounded-lg',
                'bg-[#0f0f0f] border border-gray-700',
                'text-white text-sm',
                'focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500',
                'transition-all',
              )}
              placeholder="https://yourwebsite.com"
            />
          </div>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex gap-3 border-t border-gray-800 pt-6">
        <button
          onClick={handleUpdateProfile}
          disabled={saving || !!usernameError}
          className={classNames(
            'px-6 py-2.5 text-sm font-medium rounded-lg transition-all',
            saving || usernameError
              ? 'bg-gray-700 text-gray-500 cursor-not-allowed'
              : 'bg-blue-600 text-white hover:bg-blue-700',
          )}
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
        <a
          href={`/profile/${username}`}
          target="_blank"
          rel="noopener noreferrer"
          className="px-6 py-2.5 text-sm font-medium text-gray-300 bg-[#0f0f0f] border border-gray-700 rounded-lg hover:bg-gray-800 transition-colors"
        >
          View Profile
        </a>
      </div>

      {/* Delete Account */}
      <div className="border-t border-red-900/30 pt-8">
        <h3 className="text-sm font-medium text-red-400 mb-2">Delete account</h3>
        <p className="text-sm text-gray-400 mb-4">Permanently delete your rax account. This cannot be undone.</p>
        {!showDeleteConfirm ? (
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="px-4 py-2 text-sm font-medium text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg hover:bg-red-500/20 transition-colors"
          >
            Delete Account
          </button>
        ) : (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-sm text-red-400 mb-4">
              Are you sure? This will permanently delete your account and all associated data.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleDeleteAccount}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors"
              >
                Yes, Delete My Account
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="px-4 py-2 text-sm font-medium text-gray-300 bg-[#0f0f0f] border border-gray-700 rounded-lg hover:bg-gray-800 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

