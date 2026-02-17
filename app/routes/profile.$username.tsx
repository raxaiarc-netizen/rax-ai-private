/**
 * Profile page route - /profile/:username
 */
import { json, type LoaderFunctionArgs, type MetaFunction } from '@remix-run/cloudflare';
import { useLoaderData, useNavigate } from '@remix-run/react';
import { ClientOnly } from 'remix-utils/client-only';
import { ProfileService } from '~/lib/db/ProfileService';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import {
  ArrowLeftIcon,
  LockClosedIcon,
  GlobeAltIcon,
  ClockIcon,
  PlusIcon,
  BoltIcon as RaxIcon,
  Cog6ToothIcon,
} from '@heroicons/react/24/outline';
import { EditProfileButton } from '~/components/profile/EditProfileButton.client';
import { ComponentCard } from '~/components/component-library/ComponentCard';
import { PaginatedComponents } from '~/components/profile/PaginatedComponents';
import { useState, useEffect } from 'react';
import { Header } from '~/components/header/Header';

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  if (!data) {
    return [{ title: 'Profile Not Found' }];
  }

  return [
    { title: `${data.profile.display_name || data.profile.username} - Rax.ai Profile` },
    { name: 'description', content: data.profile.bio || `View ${data.profile.display_name || data.profile.username}'s profile on Rax.ai` },
  ];
};

export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const { username } = params;

  if (!username) {
    throw new Response('Username required', { status: 400 });
  }

  const env = context.cloudflare?.env as any;
  const { supabase } = createSupabaseServerClient(request, env);
  
  // Get current user if logged in
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const profileService = new ProfileService(supabase);
  
  let profile;
  try {
    profile = await profileService.getProfileWithContent(username, user?.id);

    if (!profile) {
      throw new Response('Profile not found', { status: 404 });
    }
  } catch (error: any) {
    console.error('Error loading profile:', error);
    
    // Check if it's a database setup issue
    if (error.message?.includes('relation') || error.message?.includes('column')) {
      throw new Response(
        'Profile system not set up. Please run the database migration. Visit /api/profile/check-setup for details.',
        { status: 500 }
      );
    }
    
    // Re-throw if it's already a Response (404)
    if (error instanceof Response) {
      throw error;
    }
    
    throw new Response('Profile not found', { status: 404 });
  }

  // Check if viewer is the profile owner
  const isOwner = user?.id === profile.id;

  // Get user data for settings dialog if owner
  let userData = null;
  if (isOwner && user) {
    // Fetch credits for settings dialog
    const { data: credits } = await supabase
      .from('credits')
      .select('daily_credits, purchased_credits')
      .eq('user_id', user.id)
      .single();

    userData = {
      id: user.id,
      email: user.email || '',
      name: user.user_metadata?.name || null,
      avatar_url: user.user_metadata?.avatar_url || null,
      credits_daily: credits?.daily_credits || 100,
      credits_purchased: credits?.purchased_credits || 0,
      credits_total: (credits?.daily_credits || 100) + (credits?.purchased_credits || 0),
    };
  }

  return json({
    profile,
    isOwner,
    currentUserId: user?.id,
    userData,
  });
}

export default function ProfilePage() {
  const { profile, isOwner, userData, currentUserId } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [currentTime, setCurrentTime] = useState<string>('');

  // Check if profile is private and user is not owner
  const isPrivate = !profile.is_public && !isOwner;

  // Update time every minute
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes().toString().padStart(2, "0");
      const hour12 = ((h + 11) % 12) + 1;
      const ampm = h >= 12 ? "PM" : "AM";
      setCurrentTime(`${hour12}:${m}${ampm}`);
    };
    
    updateTime();
    const interval = setInterval(updateTime, 60000); // Update every minute
    
    return () => clearInterval(interval);
  }, []);

  const glowText = isPrivate ? "Private Account" : "Building Amazing Things with Rax.ai";

  return (
    <div className="min-h-screen bg-black dark">
      {/* Header */}
      <Header />

      {/* Main Profile Card Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12" style={{ paddingTop: 'calc(var(--header-height) + 3rem)' }}>
        <div className="relative w-full mx-auto">
          {/* Bottom Glow Effect - Blue Theme */}
          <div className="pointer-events-none absolute inset-x-0 -bottom-10 top-[72%] rounded-[28px] bg-blue-500/90 blur-3xl shadow-[0_40px_80px_-16px_rgba(61,131,255,0.8)] z-0" />

          {/* Glow Text */}
          <div className="absolute inset-x-0 -bottom-10 mx-auto w-full z-0">
            <div className="flex items-center justify-center gap-2 bg-transparent py-3 text-center text-sm font-medium text-white/90">
              <RaxIcon className="h-4 w-4" /> {glowText}
            </div>
          </div>

          {/* Main Card */}
          <div className="relative z-10 mx-auto w-full overflow-visible rounded-[28px] border-0 bg-[radial-gradient(120%_120%_at_30%_10%,#1a1a1a_0%,#0f0f10_60%,#0b0b0c_100%)] text-white shadow-2xl">
            <div className="p-6 sm:p-8">
              {/* Avatar, Name and Clock Section */}
              <div className="flex flex-wrap items-start justify-between gap-5 mb-6">
                <div className="flex items-center gap-5">
                  <div className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-full ring-2 ring-white/10">
                    {profile.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={`${profile.display_name || profile.username} avatar`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-accent-400 to-accent-600 flex items-center justify-center text-2xl font-bold">
                        {(profile.display_name || profile.username).charAt(0).toUpperCase()}
                      </div>
                    )}
                    {isPrivate && (
                      <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-gray-900 border-2 border-gray-800 flex items-center justify-center">
                        <LockClosedIcon className="w-3 h-3 text-gray-400" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">
                      {profile.display_name || profile.username}
                    </h3>
                    <p className="mt-0.5 text-sm text-neutral-400">@{profile.username}</p>
                  </div>
                </div>
                
                {/* Clock Display */}
                <div className="flex items-center gap-2 text-sm text-neutral-300 opacity-80">
                  <ClockIcon className="h-4 w-4" />
                  <span className="tabular-nums">{currentTime}</span>
                </div>
              </div>

              {/* Bio */}
              {profile.bio && (
                <p className="text-sm text-neutral-300 mb-6">{profile.bio}</p>
              )}

              {/* Stats Section */}
              <div className="grid grid-cols-4 gap-4 mb-6">
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4 border border-white/10">
                  <div className="text-2xl font-bold text-white">{profile.project_count}</div>
                  <div className="text-xs text-neutral-400 uppercase tracking-wide">Projects</div>
                </div>
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4 border border-white/10">
                  <div className="text-2xl font-bold text-white">{profile.component_count}</div>
                  <div className="text-xs text-neutral-400 uppercase tracking-wide">Components</div>
                </div>
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4 border border-white/10">
                  <div className="text-2xl font-bold text-white">{profile.saved_count || 0}</div>
                  <div className="text-xs text-neutral-400 uppercase tracking-wide">Saved</div>
                </div>
                <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-4 border border-white/10">
                  <div className="text-2xl font-bold text-blue-400">{profile.total_score}</div>
                  <div className="text-xs text-neutral-400 uppercase tracking-wide">Score</div>
                </div>
              </div>

              {/* Social Links */}
              {profile.social_links && Object.keys(profile.social_links).length > 0 && (
                <div className="flex items-center gap-2 mb-6 flex-wrap">
                  {profile.social_links.github && (
                    <a
                      href={profile.social_links.github}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/15 transition-colors"
                      title="GitHub"
                    >
                      <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                        <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" clipRule="evenodd" />
                      </svg>
                    </a>
                  )}
                  {profile.social_links.twitter && (
                    <a
                      href={profile.social_links.twitter}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/15 transition-colors"
                      title="Twitter"
                    >
                      <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M8.29 20.251c7.547 0 11.675-6.253 11.675-11.675 0-.178 0-.355-.012-.53A8.348 8.348 0 0022 5.92a8.19 8.19 0 01-2.357.646 4.118 4.118 0 001.804-2.27 8.224 8.224 0 01-2.605.996 4.107 4.107 0 00-6.993 3.743 11.65 11.65 0 01-8.457-4.287 4.106 4.106 0 001.27 5.477A4.072 4.072 0 012.8 9.713v.052a4.105 4.105 0 003.292 4.022 4.095 4.095 0 01-1.853.07 4.108 4.108 0 003.834 2.85A8.233 8.233 0 012 18.407a11.616 11.616 0 006.29 1.84" />
                      </svg>
                    </a>
                  )}
                  {profile.social_links.website && (
                    <a
                      href={profile.social_links.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/15 transition-colors"
                      title="Website"
                    >
                      <GlobeAltIcon className="w-5 h-5 text-white" />
                    </a>
                  )}
                </div>
              )}

              {/* Action Buttons */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <button
                  onClick={() => navigate(-1)}
                  className="h-12 flex items-center justify-start gap-3 rounded-2xl bg-white/10 text-white hover:bg-white/15 transition-all px-6"
                >
                  <ArrowLeftIcon className="h-4 w-4" /> Go Back
                </button>

                {isOwner && userData ? (
                  <ClientOnly fallback={
                    <button className="h-12 flex items-center justify-start gap-3 rounded-2xl bg-white/10 text-white px-6">
                      <Cog6ToothIcon className="h-4 w-4" /> Edit Profile
                    </button>
                  }>
                    {() => <EditProfileButton user={userData} />}
                  </ClientOnly>
                ) : (
                  <button className="h-12 flex items-center justify-start gap-3 rounded-2xl bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 transition-all px-6 border border-blue-500/30">
                    <PlusIcon className="h-4 w-4" /> Follow
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Content Area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {isPrivate ? (
          <div className="text-center py-16">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-800 mb-4">
              <LockClosedIcon className="w-8 h-8 text-gray-400" />
            </div>
            <h2 className="text-xl font-semibold text-white mb-2">This Account is Private</h2>
            <p className="text-gray-400">Only the profile owner can see their projects and components.</p>
          </div>
        ) : (
          <>
            {/* Components Section */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-white mb-6">
                Components {profile.component_count > 0 && `(${profile.component_count})`}
              </h2>
              <ClientOnly fallback={
                <div className="text-center py-8 text-gray-400">
                  Loading components...
                </div>
              }>
                {() => (
                  <PaginatedComponents
                    username={profile.username}
                    initialComponents={profile.components || []}
                    profileId={profile.id}
                    currentUserId={currentUserId}
                    totalCount={profile.component_count || 0}
                  />
                )}
              </ClientOnly>
            </div>

            {/* Saved Components Section */}
            {profile.saved_components && profile.saved_components.length > 0 && (
              <div className="mb-12">
                <h2 className="text-2xl font-bold text-white mb-6">Saved Components</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  <ClientOnly fallback={
                    <div className="col-span-full text-center py-8 text-gray-400">
                      Loading saved components...
                    </div>
                  }>
                    {() => (
                      <>
                        {profile.saved_components.map((component: any) => (
                          <ComponentCard
                            key={component.id}
                            component={{
                              ...component,
                              creator: component.creator || {
                                id: component.creator_id,
                                username: 'Unknown',
                                avatar: null,
                              }
                            }}
                            onSelect={(comp) => {
                              // Navigate to component detail page
                              window.location.href = `/component/${comp.component_code}`;
                            }}
                            currentUserId={currentUserId}
                          />
                        ))}
                      </>
                    )}
                  </ClientOnly>
                </div>
              </div>
            )}

            {/* Projects Section */}
            {profile.projects && profile.projects.length > 0 && (
              <div>
                <h2 className="text-2xl font-bold text-white mb-6">Projects</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {profile.projects.map((project: any) => (
                    <div
                      key={project.id}
                      className="bg-gray-800/50 backdrop-blur-sm rounded-xl p-6 border border-gray-700/50 hover:border-indigo-500/50 transition-all"
                    >
                      <div className="flex items-start justify-between mb-3">
                        <h3 className="text-lg font-semibold text-white">{project.name}</h3>
                        {project.framework && (
                          <span className="px-2 py-1 rounded-md bg-indigo-600/20 text-indigo-400 text-xs font-medium">
                            {project.framework}
                          </span>
                        )}
                      </div>
                      <p className="text-gray-400 text-sm">{project.description}</p>
                      <div className="mt-4 text-xs text-gray-500">
                        Updated {new Date(project.updated_at).toLocaleDateString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Empty State */}
            {(!profile.components || profile.components.length === 0) &&
              (!profile.saved_components || profile.saved_components.length === 0) &&
              (!profile.projects || profile.projects.length === 0) && (
                <div className="text-center py-16">
                  <p className="text-gray-400">No content yet</p>
                </div>
              )}
          </>
        )}
      </div>
    </div>
  );
}

