import React, { useState, useCallback } from 'react';
import type { TemplateEnvVar } from '~/types/template';

interface EnvVarsFormProps {
  envVars: TemplateEnvVar[];
  onSubmit: (values: Record<string, string>) => void;
  onCancel: () => void;
  isLoading?: boolean;
}

export const EnvVarsForm: React.FC<EnvVarsFormProps> = ({ envVars, onSubmit, onCancel, isLoading = false }) => {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    envVars.forEach((envVar) => {
      initial[envVar.key] = envVar.defaultValue || '';
    });
    return initial;
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({});

  const handleChange = useCallback((key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    // Clear error when user starts typing
    if (errors[key]) {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[key];
        return newErrors;
      });
    }
  }, [errors]);

  const togglePasswordVisibility = useCallback((key: string) => {
    setShowPassword((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const validateForm = useCallback((): boolean => {
    const newErrors: Record<string, string> = {};

    envVars.forEach((envVar) => {
      const value = values[envVar.key]?.trim() || '';

      // Check required fields
      if (envVar.required && !value) {
        newErrors[envVar.key] = `${envVar.label} is required`;
        return;
      }

      // Validate URL type
      if (envVar.type === 'url' && value) {
        try {
          new URL(value);
        } catch {
          newErrors[envVar.key] = 'Please enter a valid URL';
        }
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [envVars, values]);

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();

    if (validateForm()) {
      // Only include non-empty values
      const filteredValues: Record<string, string> = {};
      Object.entries(values).forEach(([key, value]) => {
        if (value.trim()) {
          filteredValues[key] = value.trim();
        }
      });
      onSubmit(filteredValues);
    }
  }, [validateForm, values, onSubmit]);

  const hasRequiredFields = envVars.some((v) => v.required);

  return (
    <form onSubmit={handleSubmit} className="env-vars-form">
      <div className="env-vars-form-header">
        <h3>Configure Environment</h3>
        <p className="env-vars-form-description">
          {hasRequiredFields
            ? 'Required variables needed to run this template.'
            : 'Optional configuration for this template.'}
        </p>
      </div>

      <div className="env-vars-form-fields">
        {envVars.map((envVar) => (
          <div key={envVar.key} className="form-group">
            <label htmlFor={envVar.key} className="form-label">
              {envVar.label}
              {envVar.required && <span className="required-indicator">*</span>}
            </label>

            <div className="env-var-input-wrapper">
              <input
                id={envVar.key}
                type={envVar.type === 'password' && !showPassword[envVar.key] ? 'password' : 'text'}
                value={values[envVar.key] || ''}
                onChange={(e) => handleChange(envVar.key, e.target.value)}
                placeholder={envVar.placeholder || `Enter ${envVar.label.toLowerCase()}`}
                className={`form-input ${errors[envVar.key] ? 'error' : ''}`}
                disabled={isLoading}
                style={{ paddingRight: envVar.type === 'password' ? '2.5rem' : undefined }}
              />

              {envVar.type === 'password' && (
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility(envVar.key)}
                  className="password-toggle-btn"
                  aria-label={showPassword[envVar.key] ? 'Hide password' : 'Show password'}
                  disabled={isLoading}
                >
                  <div className={showPassword[envVar.key] ? 'i-ph:eye-slash' : 'i-ph:eye'} />
                </button>
              )}
            </div>

            {envVar.description && (
              <p className="form-hint">{envVar.description}</p>
            )}

            {errors[envVar.key] && (
              <span className="form-error">{errors[envVar.key]}</span>
            )}
          </div>
        ))}
      </div>

      <div className="env-vars-form-actions">
        <button
          type="button"
          onClick={onCancel}
          className="btn-secondary"
          disabled={isLoading}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn-primary"
          disabled={isLoading}
        >
          {isLoading ? (
            <>
              <div className="i-ph:spinner animate-spin" />
              <span>Loading...</span>
            </>
          ) : (
            'Use Template'
          )}
        </button>
      </div>
    </form>
  );
};
