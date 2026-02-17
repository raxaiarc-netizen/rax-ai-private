import { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { classNames } from '~/utils/classNames';

interface CloudflareEnvVarsPanelProps {
  appId: string;
}

interface EnvVar {
  key: string;
  value: string;
}

export function CloudflareEnvVarsPanel({ appId }: CloudflareEnvVarsPanelProps) {
  const [envVars, setEnvVars] = useState<EnvVar[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Fetch environment variables on mount
  useEffect(() => {
    fetchEnvVars();
  }, [appId]);

  const fetchEnvVars = async () => {
    try {
      setIsLoading(true);
      const response = await fetch(`/api/cloudflare-env?appId=${appId}`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch environment variables');
      }

      const data = await response.json();
      const vars = Object.entries(data.envVars || {}).map(([key, value]) => ({
        key,
        value: value as string,
      }));
      
      setEnvVars(vars);
    } catch (error) {
      console.error('Failed to fetch env vars:', error);
      toast.error('Failed to load environment variables');
    } finally {
      setIsLoading(false);
    }
  };

  const handleEdit = (key: string, value: string) => {
    setEditingKey(key);
    setEditValue(value);
  };

  const handleSave = async (key: string) => {
    try {
      const response = await fetch('/api/cloudflare-env', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appId,
          key,
          value: editValue,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update environment variable');
      }

      // Update local state
      setEnvVars(envVars.map(v => v.key === key ? { ...v, value: editValue } : v));
      setEditingKey(null);
      toast.success('Environment variable updated (takes effect immediately)');
    } catch (error) {
      console.error('Failed to update env var:', error);
      toast.error('Failed to update environment variable');
    }
  };

  const handleCancel = () => {
    setEditingKey(null);
    setEditValue('');
  };

  const handleDelete = async (key: string) => {
    if (!confirm(`Are you sure you want to delete ${key}?`)) {
      return;
    }

    try {
      const response = await fetch('/api/cloudflare-env', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appId,
          key,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to delete environment variable');
      }

      // Update local state
      setEnvVars(envVars.filter(v => v.key !== key));
      toast.success('Environment variable deleted');
    } catch (error) {
      console.error('Failed to delete env var:', error);
      toast.error('Failed to delete environment variable');
    }
  };

  const handleAdd = async () => {
    if (!newKey.trim() || !newValue.trim()) {
      toast.error('Key and value are required');
      return;
    }

    // Validate key format
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(newKey)) {
      toast.error('Invalid key format. Use only letters, numbers, and underscores.');
      return;
    }

    try {
      const response = await fetch('/api/cloudflare-env', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appId,
          key: newKey,
          value: newValue,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to add environment variable');
      }

      // Update local state
      setEnvVars([...envVars, { key: newKey, value: newValue }]);
      setNewKey('');
      setNewValue('');
      setShowAddForm(false);
      toast.success('Environment variable added');
    } catch (error) {
      console.error('Failed to add env var:', error);
      toast.error('Failed to add environment variable');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="i-svg-spinners:90-ring-with-bg text-2xl text-bolt-elements-textSecondary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-bolt-elements-textPrimary">
            Environment Variables
          </h3>
          <p className="text-sm text-bolt-elements-textSecondary mt-1">
            Changes take effect immediately on next request (no redeployment required)
          </p>
        </div>
        <button
          onClick={() => setShowAddForm(true)}
          className={classNames(
            'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
            'bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text',
            'hover:bg-bolt-elements-button-primary-backgroundHover',
            'flex items-center gap-2',
          )}
        >
          <div className="i-ph:plus" />
          Add Variable
        </button>
      </div>

      {/* Add form */}
      {showAddForm && (
        <div className="bg-bolt-elements-background-depth-3 border border-bolt-elements-borderColor rounded-lg p-4 space-y-3">
          <div className="text-sm font-medium text-bolt-elements-textPrimary">
            Add New Variable
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-bolt-elements-textSecondary mb-1 block">
                Key
              </label>
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="API_KEY"
                className="w-full px-3 py-2 bg-bolt-elements-background-depth-2 border border-bolt-elements-borderColor rounded text-sm text-bolt-elements-textPrimary placeholder-bolt-elements-textTertiary focus:outline-none focus:ring-1 focus:ring-bolt-elements-focus"
              />
            </div>
            <div>
              <label className="text-xs text-bolt-elements-textSecondary mb-1 block">
                Value
              </label>
              <input
                type="text"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder="your_api_key_here"
                className="w-full px-3 py-2 bg-bolt-elements-background-depth-2 border border-bolt-elements-borderColor rounded text-sm text-bolt-elements-textPrimary placeholder-bolt-elements-textTertiary focus:outline-none focus:ring-1 focus:ring-bolt-elements-focus"
              />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => {
                setShowAddForm(false);
                setNewKey('');
                setNewValue('');
              }}
              className="px-3 py-1.5 rounded text-sm text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleAdd}
              className="px-3 py-1.5 rounded text-sm bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover transition-colors"
            >
              Add
            </button>
          </div>
        </div>
      )}

      {/* Environment variables list */}
      {envVars.length === 0 ? (
        <div className="text-center py-8 text-bolt-elements-textSecondary">
          <div className="i-ph:package text-3xl mb-2 opacity-50" />
          <div className="text-sm">No environment variables configured</div>
          <div className="text-xs mt-1">Click "Add Variable" to get started</div>
        </div>
      ) : (
        <div className="space-y-2">
          {envVars.map((envVar) => (
            <div
              key={envVar.key}
              className="bg-bolt-elements-background-depth-3 border border-bolt-elements-borderColor rounded-lg p-4"
            >
              {editingKey === envVar.key ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs text-bolt-elements-textSecondary mb-1 block">
                      {envVar.key}
                    </label>
                    <input
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      className="w-full px-3 py-2 bg-bolt-elements-background-depth-2 border border-bolt-elements-borderColor rounded text-sm text-bolt-elements-textPrimary focus:outline-none focus:ring-1 focus:ring-bolt-elements-focus font-mono"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSave(envVar.key)}
                      className="px-3 py-1.5 rounded text-sm bg-bolt-elements-button-primary-background text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover transition-colors"
                    >
                      Save
                    </button>
                    <button
                      onClick={handleCancel}
                      className="px-3 py-1.5 rounded text-sm text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-bolt-elements-textPrimary mb-1">
                      {envVar.key}
                    </div>
                    <div className="text-sm text-bolt-elements-textSecondary font-mono truncate">
                      {envVar.value}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleEdit(envVar.key, envVar.value)}
                      className="p-1.5 hover:bg-bolt-elements-background-depth-2 rounded transition-colors"
                      title="Edit"
                    >
                      <div className="i-ph:pencil-simple text-bolt-elements-textSecondary" />
                    </button>
                    <button
                      onClick={() => handleDelete(envVar.key)}
                      className="p-1.5 hover:bg-bolt-elements-background-depth-2 rounded transition-colors"
                      title="Delete"
                    >
                      <div className="i-ph:trash text-red-500" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
