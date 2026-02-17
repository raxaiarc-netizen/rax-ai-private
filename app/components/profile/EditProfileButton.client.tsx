/**
 * Edit Profile Button - Client Component
 * Opens the settings dialog to edit profile
 */
'use client';

import { useState } from 'react';
import { Cog6ToothIcon as SettingsIcon } from '@heroicons/react/24/outline';
import { SettingsDialog } from '~/components/settings/SettingsDialog';

interface User {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  credits_daily: number;
  credits_purchased: number;
  credits_total: number;
  period_start_total?: number;
  subscription_tier?: string;
}

interface EditProfileButtonProps {
  user: User;
}

export function EditProfileButton({ user }: EditProfileButtonProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setSettingsOpen(true)}
        className="h-12 flex items-center justify-start gap-3 rounded-2xl bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 transition-all px-6 border border-blue-500/30 w-full"
      >
        <SettingsIcon className="h-4 w-4" />
        Edit Profile
      </button>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} user={user} />
    </>
  );
}

