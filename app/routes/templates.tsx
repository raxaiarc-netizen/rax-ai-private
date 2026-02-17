import { type MetaFunction } from '@remix-run/cloudflare';
import { useNavigate, useSearchParams, Outlet, useLocation } from '@remix-run/react';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useDebounce } from 'use-debounce';
import { motion } from 'framer-motion';
import type { Template } from '~/types/template';
import { TemplateCard } from '~/components/templates/TemplateCard';
import { TEMPLATE_CATEGORIES } from '~/utils/constants';
import BackgroundRays from '~/components/ui/BackgroundRays';

export const meta: MetaFunction = () => {
  return [
    { title: 'Templates - Rax' },
    { name: 'description', content: 'Browse pre-built application templates' },
  ];
};

export default function TemplatesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialCategory = searchParams.get('category') || 'all';
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch] = useDebounce(searchQuery, 300);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [filteredTemplates, setFilteredTemplates] = useState<Template[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchedRef = useRef(false);

  // Fetch templates client-side (uses shared cache)
  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    const loadTemplates = async () => {
      const { templateCache } = await import('~/lib/services/templateCacheClient');

      const cached = templateCache.get();
      if (cached) {
        setTemplates(cached);
        setFilteredTemplates(cached);
        setIsLoading(false);

        if (templateCache.isStale()) {
          try {
            const freshTemplates = await fetchTemplatesFromAPI();
            templateCache.set(freshTemplates);
            setTemplates(freshTemplates);
          } catch {
            // Silently fail — cached data is available
          }
        }
        return;
      }

      try {
        const freshTemplates = await fetchTemplatesFromAPI();
        templateCache.set(freshTemplates);
        setTemplates(freshTemplates);
        setFilteredTemplates(freshTemplates);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load templates');
      } finally {
        setIsLoading(false);
      }
    };

    loadTemplates();
  }, []);

  // Filter templates
  useEffect(() => {
    let filtered = [...templates];

    if (selectedCategory && selectedCategory !== 'all') {
      filtered = filtered.filter((t) => t.category === selectedCategory);
    }

    if (debouncedSearch) {
      const searchLower = debouncedSearch.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.name.toLowerCase().includes(searchLower) ||
          t.label.toLowerCase().includes(searchLower) ||
          t.description.toLowerCase().includes(searchLower) ||
          t.tags?.some((tag) => tag.toLowerCase().includes(searchLower))
      );
    }

    setFilteredTemplates(filtered);
  }, [debouncedSearch, selectedCategory, templates]);

  const handleCategoryChange = useCallback((categoryId: string) => {
    setSelectedCategory(categoryId);
    setSearchParams({ category: categoryId });
  }, [setSearchParams]);

  const handleTemplateSelect = useCallback((template: Template) => {
    const slug = template.githubRepo.toLowerCase().replace(/\//g, '-');
    navigate(`/templates/${slug}`);
  }, [navigate]);

  // Child route rendering
  const isDetailPage = location.pathname !== '/templates' && location.pathname.startsWith('/templates/');
  if (isDetailPage) {
    return <Outlet />;
  }

  const templateCount = filteredTemplates.length;

  return (
    <div className="tpl-page">
      {/* ─── Rax Logo — Home Link ─── */}
      <a href="/" className="tpl-home-logo" aria-label="Go to home page">
        <img src="/ai.v2.png" alt="Rax" />
      </a>

      {/* ─── Hero Section ─── */}
      <section className="tpl-hero">
        <div className="tpl-hero-rays">
          <BackgroundRays />
        </div>
        <motion.div
          className="tpl-hero-content"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] }}
        >
          <div className="tpl-hero-text">
            <h1 className="tpl-hero-title">
              Starter templates for apps, sites, and APIs
            </h1>
            <p className="tpl-hero-subtitle">
              Build faster with production-ready templates for full-stack apps, dashboards, and more.
            </p>
          </div>
          <div className="tpl-hero-search">
            <div className="tpl-hero-search-input">
              <input
                id="search"
                type="search"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search…"
              />
              {!searchQuery && (
                <div className="tpl-search-overlay">
                  <div className="i-ph:magnifying-glass tpl-search-icon" />
                  <span className="tpl-search-placeholder">Search…</span>
                </div>
              )}
              {searchQuery && (
                <button
                  className="tpl-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <div className="i-ph:x" />
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </section>

      {/* ─── Category Pills ─── */}
      <div className="tpl-filters">
        <div className="tpl-filters-inner">
          <div className="tpl-filters-scroll">
            {TEMPLATE_CATEGORIES.map((category) => (
              <button
                key={category.id}
                className={`tpl-pill ${selectedCategory === category.id ? 'active' : ''}`}
                onClick={() => handleCategoryChange(category.id)}
              >
                {category.name}
              </button>
            ))}
          </div>
          <span className="tpl-result-count">
            {templateCount} template{templateCount !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* ─── Grid ─── */}
      <main className="tpl-content">
        {isLoading ? (
          <TemplateSkeletonGrid />
        ) : error ? (
          <div className="tpl-empty">
            <div className="i-ph:warning-circle tpl-empty-icon" />
            <h3>Failed to Load Templates</h3>
            <p>{error}</p>
            <button className="tpl-btn-primary" onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        ) : filteredTemplates.length === 0 ? (
          <div className="tpl-empty">
            <div className="i-ph:folder-open tpl-empty-icon" />
            <h3>No templates found</h3>
            <p>Try adjusting your search or category filter</p>
            <button className="tpl-btn-ghost" onClick={() => { setSearchQuery(''); handleCategoryChange('all'); }}>
              Clear Filters
            </button>
          </div>
        ) : (
          <motion.div
            className="tpl-grid"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25 }}
            key={selectedCategory}
          >
            {filteredTemplates.map((template, i) => (
              <motion.div
                key={template.githubRepo}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i * 0.03, 0.3) }}
              >
                <TemplateCard
                  template={template}
                  onSelect={handleTemplateSelect}
                />
              </motion.div>
            ))}
          </motion.div>
        )}
      </main>
    </div>
  );
}

function TemplateSkeletonGrid() {
  return (
    <div className="tpl-grid">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="tpl-skeleton">
          <div className="tpl-skeleton-img" />
          <div className="tpl-skeleton-body">
            <div className="tpl-skeleton-line w60" />
            <div className="tpl-skeleton-line w90" />
            <div className="tpl-skeleton-line w40" />
          </div>
        </div>
      ))}
    </div>
  );
}

async function fetchTemplatesFromAPI(): Promise<Template[]> {
  const templatesUrl = new URL(`${window.location.origin}/api/templates/list`);
  const response = await fetch(templatesUrl.toString());
  const data = await response.json() as any;
  if (data.error) throw new Error(data.error);
  return data.templates || [];
}
