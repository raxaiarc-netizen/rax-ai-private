import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import type { Template } from '~/types/template';
import { getTemplateGradient } from '~/utils/templateUtils';
import { EnvVarsForm } from './EnvVarsForm';

interface TemplateDetailModalProps {
  template: Template | null;
  isOpen: boolean;
  onClose: () => void;
  onUseTemplate: (template: Template, envValues: Record<string, string>) => void;
}

export const TemplateDetailModal: React.FC<TemplateDetailModalProps> = ({
  template,
  isOpen,
  onClose,
  onUseTemplate,
}) => {
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = useCallback(
    async (envValues: Record<string, string>) => {
      if (!template) return;
      setIsLoading(true);
      try {
        await onUseTemplate(template, envValues);
      } catch (error) {
        console.error('Error using template:', error);
        setIsLoading(false);
      }
    },
    [template, onUseTemplate]
  );

  if (!template) return null;
  const { metadata } = template;
  const hasEnvVars = metadata?.env_vars && metadata.env_vars.length > 0;
  const hasDescription = template.description && template.description !== 'No description available';

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="modal-content"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: "spring", duration: 0.5, bounce: 0.3 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button className="modal-close" onClick={onClose} aria-label="Close dialog">
              <div className="i-ph:x" />
            </button>

            {/* Left Panel - Template Details */}
            <div className="modal-left">
              {metadata?.preview_image ? (
                <img
                  src={metadata.preview_image}
                  alt={template.label}
                  className="modal-image"
                />
              ) : (
                <div
                  className="modal-image"
                  style={{
                    background: getTemplateGradient(template.name),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <div
                    className={`i-ph:${template.icon || 'code'}`}
                    style={{ fontSize: '4rem', color: 'white', opacity: 0.8 }}
                  />
                </div>
              )}

              <h2 className="modal-title">{template.label}</h2>

              {template.category && (
                <div style={{ marginBottom: '1rem' }}>
                  <span className="card-badge">{template.category}</span>
                </div>
              )}

              <p className="modal-description">
                {metadata?.longDescription || (hasDescription ? template.description : 'A ready-to-use template to kickstart your project')}
              </p>

              {metadata?.features && metadata.features.length > 0 && (
                <div className="modal-section">
                  <h4 className="modal-section-title">Features</h4>
                  <ul className="feature-list">
                    {metadata.features.map((feature, i) => (
                      <li key={i}>
                        <div className="i-ph:check-circle check-icon" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {metadata?.tech_stack && metadata.tech_stack.length > 0 && (
                <div className="modal-section">
                  <h4 className="modal-section-title">Tech Stack</h4>
                  <div className="tech-stack" style={{ gap: '0.5rem' }}>
                    {metadata.tech_stack.map((tech) => (
                      <span key={tech} className="card-badge">
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {(metadata?.author || metadata?.license) && (
                <div className="modal-section">
                  <h4 className="modal-section-title">Information</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {metadata.author && (
                      <div className="modal-info-item">
                        <div className="i-ph:user" />
                        <span>{metadata.author}</span>
                      </div>
                    )}
                    {metadata.license && (
                      <div className="modal-info-item">
                        <div className="i-ph:certificate" />
                        <span>{metadata.license}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {metadata?.demo_url && (
                <div className="modal-section">
                  <a
                    href={metadata.demo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary"
                    style={{ display: 'inline-flex', width: 'auto' }}
                  >
                    <div className="i-ph:arrow-square-out" />
                    View Demo
                  </a>
                </div>
              )}
            </div>

            {/* Right Panel - Configuration */}
            <div className="modal-right">
              {hasEnvVars ? (
                <EnvVarsForm
                  envVars={metadata.env_vars}
                  onSubmit={handleSubmit}
                  onCancel={onClose}
                  isLoading={isLoading}
                />
              ) : (
                <div className="modal-ready-state">
                  <div className="modal-ready-icon">
                    <div className="i-ph:rocket-launch" style={{ fontSize: '1.5rem', color: 'var(--primary)' }} />
                  </div>
                  <h3 className="modal-ready-title">Ready to Use</h3>
                  <p className="modal-ready-description">
                    No configuration needed. This template is ready to deploy.
                  </p>
                  <button
                    className="btn-primary"
                    onClick={() => handleSubmit({})}
                    disabled={isLoading}
                    style={{ width: '100%' }}
                  >
                    {isLoading ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'center' }}>
                        <div className="i-ph:spinner animate-spin" />
                        <span>Loading...</span>
                      </div>
                    ) : (
                      <>
                        <div className="i-ph:rocket-launch" />
                        <span>Create Project</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
