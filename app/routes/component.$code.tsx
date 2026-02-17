import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { useLoaderData, useNavigate } from '@remix-run/react';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { useState, useRef, useEffect } from 'react';
import { toast } from 'react-toastify';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  const { supabase } = createSupabaseServerClient(request, context.cloudflare.env);
  const { code } = params;

  if (!code) {
    throw new Response('Component code is required', { status: 400 });
  }

  try {
    const { data: component, error } = await supabase
      .from('components')
      .select(`
        *,
        creator:creator_id (
          id,
          email,
          raw_user_meta_data
        ),
        category:category_id (
          id,
          name
        )
      `)
      .eq('component_code', code)
      .single();

    if (error || !component) {
      throw new Response('Component not found', { status: 404 });
    }

    // Format creator info
    const formattedComponent = {
      ...component,
      creator: component.creator
        ? {
            id: component.creator.id,
            username: component.creator.raw_user_meta_data?.name || component.creator.email?.split('@')[0] || 'User',
            avatar: component.creator.raw_user_meta_data?.avatar_url || null,
          }
        : null,
    };

    return json({ component: formattedComponent });
  } catch (error) {
    console.error('Error loading component:', error);
    throw new Response('Internal server error', { status: 500 });
  }
}

export default function ComponentDetailPage() {
  const { component } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [copied, setCopied] = useState<'html' | 'css' | null>(null);

  useEffect(() => {
    if (iframeRef.current) {
      const iframe = iframeRef.current;
      const doc = iframe.contentDocument || iframe.contentWindow?.document;

      if (doc) {
        const content = `
          <!DOCTYPE html>
          <html>
            <head>
              <style>
                body {
                  margin: 0;
                  padding: 32px;
                  display: flex;
                  align-items: center;
                  justify-center;
                  min-height: 100vh;
                  font-family: 'Poppins', system-ui, -apple-system, sans-serif;
                }
                ${!component.is_embedded_css ? component.css_code : ''}
              </style>
            </head>
            <body>
              ${component.html_code}
            </body>
          </html>
        `;

        doc.open();
        doc.write(content);
        doc.close();
      }
    }
  }, [component]);

  const handleCopy = (type: 'html' | 'css', code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(type);
    toast.success(`${type.toUpperCase()} copied to clipboard!`);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleVote = async (voteType: 'upvote' | 'downvote') => {
    try {
      await fetch('/api/components/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          component_id: component.id,
          vote_type: voteType,
        }),
      });
      toast.success('Vote recorded!');
      // Optionally reload the page to show updated counts
      window.location.reload();
    } catch (error) {
      console.error('Error voting:', error);
      toast.error('Failed to vote');
    }
  };

  return (
    <div className="min-h-screen bg-rax-elements-background-depth-1 text-rax-elements-textPrimary">
      {/* Header */}
      <div className="border-b border-rax-elements-borderColor bg-rax-elements-background-depth-2">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 text-rax-elements-textSecondary hover:text-rax-elements-textPrimary transition-colors"
          >
            <div className="i-ph:arrow-left text-xl" />
            Back
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={() => handleVote('upvote')}
              className="flex items-center gap-2 px-4 py-2 bg-rax-elements-background-depth-3 hover:bg-green-500/10 text-rax-elements-textPrimary hover:text-green-500 rounded-lg transition-colors"
            >
              <div className="i-ph:arrow-up-bold" />
              {component.upvotes}
            </button>
            <button
              onClick={() => handleVote('downvote')}
              className="flex items-center gap-2 px-4 py-2 bg-rax-elements-background-depth-3 hover:bg-red-500/10 text-rax-elements-textPrimary hover:text-red-500 rounded-lg transition-colors"
            >
              <div className="i-ph:arrow-down-bold" />
              {component.downvotes}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Component Info */}
        <div className="mb-8">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h1 className="text-4xl font-bold mb-2">{component.name}</h1>
              <p className="text-rax-elements-textTertiary font-mono text-sm">
                Code: {component.component_code}
              </p>
            </div>
            {component.category && (
              <span className="px-3 py-1 bg-accent-500/20 text-accent-500 rounded-lg text-sm font-medium">
                {component.category.name}
              </span>
            )}
          </div>

          {component.description && (
            <p className="text-rax-elements-textSecondary text-lg mb-4">{component.description}</p>
          )}

          {/* Creator */}
          <div className="flex items-center gap-3 mb-6">
            {component.creator.avatar ? (
              <img
                src={component.creator.avatar}
                alt={component.creator.username}
                className="w-10 h-10 rounded-full"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-accent-500/20 flex items-center justify-center">
                <div className="i-ph:user text-accent-500" />
              </div>
            )}
            <div>
              <p className="text-sm text-rax-elements-textSecondary">Created by</p>
              <p className="text-rax-elements-textPrimary font-medium">@{component.creator.username}</p>
            </div>
          </div>

          {/* Stats */}
          <div className="flex items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <div className="i-ph:eye text-rax-elements-textSecondary" />
              <span>{component.usage_count} uses</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="i-ph:thumbs-up text-green-500" />
              <span>{component.upvotes - component.downvotes} net score</span>
            </div>
          </div>
        </div>

        {/* Preview */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold mb-4">Preview</h2>
          <div className="bg-white rounded-lg border-2 border-rax-elements-borderColor overflow-hidden" style={{ height: '400px' }}>
            <iframe
              ref={iframeRef}
              title={`Preview of ${component.name}`}
              className="w-full h-full border-none"
              sandbox="allow-same-origin"
            />
          </div>
        </div>

        {/* Code */}
        <div className="space-y-6">
          {/* HTML */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-2xl font-bold">HTML</h2>
              <button
                onClick={() => handleCopy('html', component.html_code)}
                className="flex items-center gap-2 px-4 py-2 bg-rax-elements-background-depth-2 hover:bg-rax-elements-background-depth-3 text-rax-elements-textPrimary rounded-lg transition-colors"
              >
                <div className={copied === 'html' ? 'i-ph:check' : 'i-ph:copy'} />
                {copied === 'html' ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <pre className="p-4 bg-rax-elements-background-depth-2 rounded-lg border border-rax-elements-borderColor overflow-x-auto">
              <code className="text-sm">{component.html_code}</code>
            </pre>
          </div>

          {/* CSS */}
          {component.css_code && !component.is_embedded_css && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-2xl font-bold">CSS</h2>
                <button
                  onClick={() => handleCopy('css', component.css_code)}
                  className="flex items-center gap-2 px-4 py-2 bg-rax-elements-background-depth-2 hover:bg-rax-elements-background-depth-3 text-rax-elements-textPrimary rounded-lg transition-colors"
                >
                  <div className={copied === 'css' ? 'i-ph:check' : 'i-ph:copy'} />
                  {copied === 'css' ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <pre className="p-4 bg-rax-elements-background-depth-2 rounded-lg border border-rax-elements-borderColor overflow-x-auto">
                <code className="text-sm">{component.css_code}</code>
              </pre>
            </div>
          )}

          {component.is_embedded_css && (
            <p className="text-rax-elements-textSecondary italic">CSS is embedded in HTML</p>
          )}
        </div>
      </div>
    </div>
  );
}

