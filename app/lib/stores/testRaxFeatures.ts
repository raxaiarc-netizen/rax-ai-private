/**
 * Test-Rax Features Settings Store
 * Manages settings for Test-Rax features in Web-Rax
 */

import { atom } from 'nanostores';

export interface TestRaxFeaturesSettings {
  // Git-style versioning
  enableGitVersioning: boolean;
  maxCommitsToKeep: number;
  
  // Security scanning
  enableSecurityScanning: boolean;
  blockCriticalRisks: boolean;
  
  // Auto-fix
  enableAutoFix: boolean;
  autoFixThreshold: number; // Max errors to auto-fix
  
  // Build commands
  enableCustomBuildCommands: boolean;
  defaultPackageManager: 'npm' | 'pnpm' | 'yarn' | 'bun';
}

export const DEFAULT_SETTINGS: TestRaxFeaturesSettings = {
  enableGitVersioning: true,
  maxCommitsToKeep: 100,
  
  enableSecurityScanning: true,
  blockCriticalRisks: true,
  
  enableAutoFix: true,
  autoFixThreshold: 10,
  
  enableCustomBuildCommands: true,
  defaultPackageManager: 'pnpm',
};

export const testRaxFeaturesSettings = atom<TestRaxFeaturesSettings>(DEFAULT_SETTINGS);

/**
 * Load settings from localStorage
 */
export function loadTestRaxFeaturesSettings() {
  if (typeof window === 'undefined') {
    return DEFAULT_SETTINGS;
  }
  
  try {
    const stored = localStorage.getItem('rax-testRax-features-settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      testRaxFeaturesSettings.set({ ...DEFAULT_SETTINGS, ...parsed });
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch (error) {
    console.error('Failed to load Test-Rax features settings:', error);
  }
  
  return DEFAULT_SETTINGS;
}

/**
 * Save settings to localStorage
 */
export function saveTestRaxFeaturesSettings(settings: TestRaxFeaturesSettings) {
  testRaxFeaturesSettings.set(settings);
  
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('rax-testRax-features-settings', JSON.stringify(settings));
    } catch (error) {
      console.error('Failed to save Test-Rax features settings:', error);
    }
  }
}

/**
 * Update specific setting
 */
export function updateTestRaxFeaturesSetting<K extends keyof TestRaxFeaturesSettings>(
  key: K,
  value: TestRaxFeaturesSettings[K]
) {
  const current = testRaxFeaturesSettings.get();
  const updated = { ...current, [key]: value };
  saveTestRaxFeaturesSettings(updated);
}

/**
 * Reset to defaults
 */
export function resetTestRaxFeaturesSettings() {
  saveTestRaxFeaturesSettings(DEFAULT_SETTINGS);
}

// Initialize settings on load
if (typeof window !== 'undefined') {
  loadTestRaxFeaturesSettings();
}
