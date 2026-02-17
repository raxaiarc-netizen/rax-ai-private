/**
 * Profile Card Component
 * Displays user profile information in a card format
 */
import { Link } from '@remix-run/react';
import { LockClosedIcon } from '@heroicons/react/24/outline';
import type { ProfileStats } from '~/lib/db/ProfileService';

interface ProfileCardProps {
  profile: ProfileStats;
  className?: string;
}

export function ProfileCard({ profile, className = '' }: ProfileCardProps) {
  const initials = (profile.display_name || profile.username)
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <Link
      to={`/profile/${profile.username}`}
      className={`block bg-gray-800/50 backdrop-blur-sm rounded-xl border border-gray-700/50 hover:border-indigo-500/50 transition-all p-6 ${className}`}
    >
      <div className="flex items-start gap-4">
        {/* Avatar */}
        <div className="relative flex-shrink-0">
          <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-accent-400 to-accent-600 p-0.5">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.display_name || profile.username}
                className="w-full h-full rounded-lg object-cover"
              />
            ) : (
              <div className="w-full h-full rounded-lg bg-gray-800 flex items-center justify-center text-xl font-bold text-white">
                {initials}
              </div>
            )}
          </div>
          {!profile.is_public && (
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-gray-900 border border-gray-700 flex items-center justify-center">
              <LockClosedIcon className="w-3 h-3 text-gray-400" />
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-lg font-semibold text-white truncate">
              {profile.display_name || profile.username}
            </h3>
            {!profile.is_public && (
              <span className="px-2 py-0.5 rounded-full bg-gray-700 text-xs text-gray-300">Private</span>
            )}
          </div>
          <p className="text-sm text-gray-400 mb-3">@{profile.username}</p>

          {profile.bio && (
            <p className="text-sm text-gray-300 line-clamp-2 mb-3">{profile.bio}</p>
          )}

          {/* Stats */}
          <div className="flex items-center gap-4 text-sm">
            <div className="flex items-center gap-1">
              <span className="font-medium text-white">{profile.project_count}</span>
              <span className="text-gray-400">projects</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="font-medium text-white">{profile.component_count}</span>
              <span className="text-gray-400">components</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="font-medium text-indigo-400">{profile.total_score}</span>
              <span className="text-gray-400">score</span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

/**
 * Profile Card Skeleton for loading states
 */
export function ProfileCardSkeleton() {
  return (
    <div className="bg-gray-800/50 backdrop-blur-sm rounded-xl border border-gray-700/50 p-6 animate-pulse">
      <div className="flex items-start gap-4">
        <div className="w-16 h-16 rounded-lg bg-gray-700" />
        <div className="flex-1">
          <div className="h-5 bg-gray-700 rounded w-32 mb-2" />
          <div className="h-4 bg-gray-700 rounded w-24 mb-3" />
          <div className="h-4 bg-gray-700 rounded w-full mb-3" />
          <div className="flex gap-4">
            <div className="h-4 bg-gray-700 rounded w-20" />
            <div className="h-4 bg-gray-700 rounded w-20" />
            <div className="h-4 bg-gray-700 rounded w-20" />
          </div>
        </div>
      </div>
    </div>
  );
}


