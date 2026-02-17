import { atom } from 'nanostores';
import { logStore } from './logs';

export type Theme = 'dark';

export const kTheme = 'rax_theme';

export function themeIsDark() {
  return true; // Always dark mode
}

export const DEFAULT_THEME = 'dark';

export const themeStore = atom<Theme>('dark');

// Initialize dark mode on load
if (!import.meta.env.SSR) {
  // Always set dark theme
  localStorage.setItem(kTheme, 'dark');
  document.querySelector('html')?.setAttribute('data-theme', 'dark');
  
  // Update user profile to dark if it exists
  try {
    const userProfile = localStorage.getItem('rax_user_profile');
    if (userProfile) {
      const profile = JSON.parse(userProfile);
      profile.theme = 'dark';
      localStorage.setItem('rax_user_profile', JSON.stringify(profile));
    }
  } catch (error) {
    console.error('Error updating user profile theme:', error);
  }
  
  logStore.logSystem('Application theme: dark mode (forced)');
}

// Legacy function - no longer toggles, just maintains dark mode
export function toggleTheme() {
  // Do nothing - theme is always dark
  logStore.logSystem('Theme is locked to dark mode');
}
