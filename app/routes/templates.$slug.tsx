import { json, type MetaFunction, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { useLoaderData, useNavigate } from '@remix-run/react';
import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import type { Template } from '~/types/template';
import { getTemplateGradient } from '~/utils/templateUtils';
import { EnvVarsForm } from '~/components/templates/EnvVarsForm';
import BackgroundRays from '~/components/ui/BackgroundRays';

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  if (!data?.template) {
    return [{ title: 'Template Not Found - Rax' }];
  }
  return [
    { title: `${data.template.label} - Rax Templates` },
    { name: 'description', content: data.template.description || 'Pre-built application template' },
  ];
};

export async function loader({ params, request }: LoaderFunctionArgs) {
  const { slug } = params;
  const url = new URL(request.url);

  if (!slug) {
    throw new Response('Template not found', { status: 404 });
  }

  try {
    const templatesUrl = new URL(`${url.origin}/api/templates/list`);
    const templatesResponse = await fetch(templatesUrl.toString());
    const templatesData = (await templatesResponse.json()) as { templates?: Template[] };

    const template = templatesData.templates?.find((t: Template) => {
      const templateSlug = t.githubRepo.toLowerCase().replace(/\//g, '-');
      return templateSlug === slug.toLowerCase();
    });

    if (!template) {
      throw new Response('Template not found', { status: 404 });
    }

    return json({ template });
  } catch (error) {
    throw new Response('Failed to load template', { status: 500 });
  }
}

// Blur-in animation variants matching reference
const blurVariants = {
  hidden: {
    opacity: 0,
    filter: 'blur(12px)',
    y: 12,
  },
  visible: {
    opacity: 1,
    filter: 'blur(0px)',
    y: 0,
    transition: {
      type: 'spring',
      bounce: 0.3,
      duration: 1.5,
    },
  },
};

export default function TemplateDetailPage() {
  const { template } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);

  const { metadata } = template;
  const hasEnvVars = metadata?.env_vars && metadata.env_vars.length > 0;

  const handleUseTemplate = useCallback(
    async (envValues: Record<string, string>) => {
      setIsLoading(true);
      try {
        const envData = btoa(JSON.stringify(envValues));
        navigate(`/?template=${encodeURIComponent(template.githubRepo)}&env=${envData}`);
      } catch (error) {
        console.error('Error using template:', error);
        setIsLoading(false);
      }
    },
    [template, navigate]
  );

  const description = template.description && template.description !== 'No description available'
    ? template.description
    : `${template.label} is a ready-to-use template that helps you get started quickly.`;

  return (
    <div className="td-page">
      {/* ─── Rax Logo — Home Link ─── */}
      <a href="/" className="tpl-home-logo" aria-label="Go to home page">
        <img src="/ai.v2.png" alt="Rax" />
      </a>

      {/* ─── Background Rays + Gradient ─── */}
      <BackgroundRays />
      <div className="td-bg-gradient" />

      {/* ─── Hero Section ─── */}
      <section className="td-hero">
        <div className="td-hero-container">
          <motion.div
            className="td-hero-content"
            initial="hidden"
            animate="visible"
            transition={{ staggerChildren: 0.08, delayChildren: 0.1 }}
          >
            {/* Breadcrumb / Back nav */}
            <motion.nav className="td-nav" variants={blurVariants}>
              <button className="td-nav-link" onClick={() => navigate('/templates')}>
                <div className="i-ph:arrow-left" />
                <span>Templates</span>
              </button>
              <span className="td-nav-sep">/</span>
              <span className="td-nav-current">{template.label}</span>
            </motion.nav>

            {/* Meta badges */}
            <motion.div className="td-meta" variants={blurVariants}>
              {template.category && (
                <span className="td-badge">{template.category}</span>
              )}
              {metadata?.author && (
                <span className="td-meta-item">
                  <div className="i-ph:user" />
                  {metadata.author}
                </span>
              )}
              {metadata?.license && (
                <span className="td-meta-item">{metadata.license}</span>
              )}
            </motion.div>

            {/* Title */}
            <motion.h1 className="td-title" variants={blurVariants}>
              {template.label}
            </motion.h1>

            {/* Description */}
            <motion.p className="td-description" variants={blurVariants}>
              {metadata?.longDescription || description}
            </motion.p>

            {/* Action Buttons */}
            <motion.div className="td-actions" variants={blurVariants}>
              <div className="td-action-primary-wrap">
                <button
                  className="td-action-primary"
                  onClick={() => {
                    const configSection = document.getElementById('config-section');
                    if (configSection) {
                      configSection.scrollIntoView({ behavior: 'smooth' });
                    } else if (!hasEnvVars) {
                      handleUseTemplate({});
                    }
                  }}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <span className="text-nowrap">
                      <div className="i-ph:spinner animate-spin" style={{ display: 'inline-block', marginRight: '0.375rem', verticalAlign: 'middle' }} />
                      Loading…
                    </span>
                  ) : (
                    <span className="text-nowrap">Use This Template</span>
                  )}
                </button>
              </div>

              <a
                href={`https://github.com/${template.githubRepo}`}
                target="_blank"
                rel="noreferrer noopener"
                className="td-action-ghost"
              >
                <div className="i-ph:github-logo" />
                <span className="text-nowrap">View Source</span>
              </a>

              {metadata?.demo_url && (
                <a
                  href={metadata.demo_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="td-action-ghost"
                >
                  <div className="i-ph:arrow-square-out" />
                  <span className="text-nowrap">Live Preview</span>
                </a>
              )}
            </motion.div>
          </motion.div>

          {/* ─── Preview Image ─── */}
          <motion.div
            className="td-preview-wrapper"
            initial={{ opacity: 0, filter: 'blur(12px)', y: 12 }}
            animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
            transition={{ type: 'spring', bounce: 0.3, duration: 1.5, delay: 0.5 }}
          >
            <div className="td-preview-fade" aria-hidden />
            <div className="td-preview-frame">
              {metadata?.preview_image ? (
                <img
                  src={metadata.preview_image}
                  alt={`Preview of ${template.label}`}
                  className="td-preview-img"
                />
              ) : (
                <div
                  className="td-preview-placeholder"
                  style={{ background: getTemplateGradient(template.name) }}
                >
                  <div className="i-ph:code" style={{ fontSize: '3rem', color: 'white', opacity: 0.4 }} />
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Details Section ─── */}
      <section className="td-details">
        <div className="td-details-container">
          <div className="td-details-grid">
            {/* Left: Features & Config */}
            <div className="td-details-main">
              {/* Features */}
              {metadata?.features && metadata.features.length > 0 && (
                <motion.div
                  className="td-section"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5 }}
                >
                  <h2 className="td-section-title">Features</h2>
                  <ul className="td-features">
                    {metadata.features.map((feature: string, i: number) => (
                      <li key={i}>
                        <div className="i-ph:check-circle td-check" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              )}

              {/* Configuration */}
              {hasEnvVars && (
                <motion.div
                  className="td-section"
                  id="config-section"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5 }}
                >
                  <h2 className="td-section-title">Configuration</h2>
                  <div className="td-config-card">
                    <EnvVarsForm
                      envVars={metadata.env_vars}
                      onSubmit={handleUseTemplate}
                      onCancel={() => navigate('/templates')}
                      isLoading={isLoading}
                    />
                  </div>
                </motion.div>
              )}

              {/* Fallback when no features and no env vars */}
              {(!metadata?.features || metadata.features.length === 0) && !hasEnvVars && (
                <motion.div
                  className="td-section"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5 }}
                >
                  <h2 className="td-section-title">Getting Started</h2>
                  <p className="td-body-text">
                    This template is ready to use right away. Click "Use This Template" to create a new project based on this template. You can customize it however you like once it's set up.
                  </p>
                </motion.div>
              )}
            </div>

            {/* Right: Sidebar */}
            <aside className="td-sidebar">
              {/* Tech Stack */}
              {metadata?.tech_stack && metadata.tech_stack.length > 0 && (
                <div className="td-sidebar-card">
                  <h3 className="td-sidebar-heading">Tech Stack</h3>
                  <div className="td-tag-group">
                    {metadata.tech_stack.map((tech: string) => (
                      <span key={tech} className="td-tag td-tag-tech">{tech}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Info */}
              <div className="td-sidebar-card">
                <h3 className="td-sidebar-heading">Details</h3>
                {template.category && (
                  <div className="td-info-row">
                    <span className="td-info-label">Category</span>
                    <span className="td-info-value">{template.category}</span>
                  </div>
                )}
                {metadata?.author && (
                  <div className="td-info-row">
                    <span className="td-info-label">Author</span>
                    <span className="td-info-value">{metadata.author}</span>
                  </div>
                )}
                {metadata?.license && (
                  <div className="td-info-row">
                    <span className="td-info-label">License</span>
                    <span className="td-info-value">{metadata.license}</span>
                  </div>
                )}
                {template.tags && template.tags.length > 0 && (
                  <div className="td-info-tags">
                    <span className="td-info-label">Tags</span>
                    <div className="td-tag-group">
                      {template.tags.map((tag) => (
                        <span key={tag} className="td-tag">{tag}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Links */}
              <div className="td-sidebar-card">
                <h3 className="td-sidebar-heading">Resources</h3>
                <a
                  href={`https://github.com/${template.githubRepo}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="td-resource-link"
                >
                  <div className="i-ph:github-logo" />
                  <span>View on GitHub</span>
                  <div className="i-ph:arrow-square-out td-link-external" />
                </a>
                {metadata?.demo_url && (
                  <a
                    href={metadata.demo_url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="td-resource-link"
                  >
                    <div className="i-ph:globe" />
                    <span>Live Demo</span>
                    <div className="i-ph:arrow-square-out td-link-external" />
                  </a>
                )}
              </div>
            </aside>
          </div>
        </div>
      </section>
    </div>
  );
}
