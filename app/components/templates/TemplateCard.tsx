import React from 'react';
import type { Template } from '~/types/template';
import { getTemplateGradient } from '~/utils/templateUtils';

interface TemplateCardProps {
  template: Template;
  onSelect: (template: Template) => void;
}

export const TemplateCard: React.FC<TemplateCardProps> = ({ template, onSelect }) => {
  const { metadata } = template;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(template);
  };

  const hasDescription = template.description && template.description !== 'No description available';
  const hasTechStack = metadata?.tech_stack && metadata.tech_stack.length > 0;

  return (
    <div className="tpl-card" onClick={handleClick}>
      <div className="tpl-card-img">
        {metadata?.preview_image ? (
          <img
            src={metadata.preview_image}
            alt={template.label}
            loading="lazy"
          />
        ) : (
          <div
            className="tpl-card-gradient"
            style={{ background: getTemplateGradient(template.name) }}
          >
            <div className="i-ph:code" style={{ fontSize: '2rem', color: 'white', opacity: 0.5 }} />
          </div>
        )}
        <div className="tpl-card-hover">
          <span className="tpl-card-hover-text">
            <div className="i-ph:arrow-right" />
            View
          </span>
        </div>
      </div>

      <div className="tpl-card-body">
        <div className="tpl-card-row">
          <h3 className="tpl-card-title">{template.label}</h3>
          {template.category && (
            <span className="tpl-card-cat">{template.category}</span>
          )}
        </div>

        <p className="tpl-card-desc">
          {hasDescription ? template.description : 'A ready-to-use template to kickstart your project'}
        </p>

        {hasTechStack && (
          <div className="tpl-card-stack">
            {metadata!.tech_stack!.slice(0, 4).map((tech) => (
              <span key={tech} className="tpl-card-tech">{tech}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const TemplateCardSkeleton: React.FC = () => {
  return (
    <div className="tpl-card tpl-card--skeleton">
      <div className="tpl-card-img" />
      <div className="tpl-card-body">
        <div className="tpl-skeleton-line w60" />
        <div className="tpl-skeleton-line w90" />
        <div className="tpl-skeleton-line w40" />
      </div>
    </div>
  );
};
