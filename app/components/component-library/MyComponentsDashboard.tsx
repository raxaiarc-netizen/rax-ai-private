import React, { useState, useEffect } from 'react';
import { ComponentCard } from './ComponentCard';
import { ComponentGridSkeleton } from './ComponentCardSkeleton';
import { ComponentUploadModal } from './ComponentUploadModal';
import { toast } from 'react-toastify';

interface Component {
  id: string;
  component_code: string;
  name: string;
  description: string;
  html_code: string;
  css_code: string;
  is_embedded_css: boolean;
  usage_count: number;
  upvotes: number;
  downvotes: number;
  creator: {
    id: string;
    username: string;
    avatar: string | null;
  };
  category: {
    id: string;
    name: string;
  } | null;
  created_at: string;
}

export const MyComponentsDashboard: React.FC = () => {
  const [components, setComponents] = useState<Component[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'recent' | 'popular' | 'top_rated'>('recent');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [editingComponent, setEditingComponent] = useState<Component | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchComponents = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/components/my-components?sort_by=${sortBy}`, {
        credentials: 'include',
      });
      const data = await response.json();

      if (response.ok && data.components) {
        setComponents(data.components);
      } else {
        toast.error('Failed to load components');
      }
    } catch (error) {
      console.error('Error fetching components:', error);
      toast.error('Failed to load components');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchComponents();
  }, [sortBy]);

  const handleEdit = (component: Component) => {
    setEditingComponent(component);
    setShowUploadModal(true);
  };

  const handleDelete = async (component: Component) => {
    if (!confirm(`Are you sure you want to delete "${component.name}"?`)) {
      return;
    }

    setDeletingId(component.id);
    try {
      const response = await fetch(`/api/components/delete/${component.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (response.ok) {
        toast.success('Component deleted successfully');
        fetchComponents();
      } else {
        const data = await response.json();
        toast.error(data.error || 'Failed to delete component');
      }
    } catch (error) {
      console.error('Error deleting component:', error);
      toast.error('Failed to delete component');
    } finally {
      setDeletingId(null);
    }
  };

  const totalStats = {
    total: components.length,
    totalUses: components.reduce((sum, c) => sum + c.usage_count, 0),
    totalUpvotes: components.reduce((sum, c) => sum + c.upvotes, 0),
    totalDownvotes: components.reduce((sum, c) => sum + c.downvotes, 0),
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-rax-elements-textPrimary">My Components</h1>
          <p className="text-rax-elements-textSecondary mt-1">
            Manage your uploaded components
          </p>
        </div>
        <button
          onClick={() => {
            setEditingComponent(null);
            setShowUploadModal(true);
          }}
          className="px-6 py-3 bg-accent-500 hover:bg-accent-600 text-white rounded-lg transition-colors flex items-center gap-2 font-medium"
        >
          <div className="i-ph:plus text-xl" />
          Upload Component
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-rax-elements-background-depth-2 border border-rax-elements-borderColor rounded-lg p-4">
          <div className="text-2xl font-bold text-rax-elements-textPrimary">{totalStats.total}</div>
          <div className="text-sm text-rax-elements-textSecondary">Total Components</div>
        </div>
        <div className="bg-rax-elements-background-depth-2 border border-rax-elements-borderColor rounded-lg p-4">
          <div className="text-2xl font-bold text-rax-elements-textPrimary">{totalStats.totalUses}</div>
          <div className="text-sm text-rax-elements-textSecondary">Total Uses</div>
        </div>
        <div className="bg-rax-elements-background-depth-2 border border-rax-elements-borderColor rounded-lg p-4">
          <div className="text-2xl font-bold text-green-500">{totalStats.totalUpvotes}</div>
          <div className="text-sm text-rax-elements-textSecondary">Total Upvotes</div>
        </div>
        <div className="bg-rax-elements-background-depth-2 border border-rax-elements-borderColor rounded-lg p-4">
          <div className="text-2xl font-bold text-rax-elements-textPrimary">
            +{totalStats.totalUpvotes - totalStats.totalDownvotes}
          </div>
          <div className="text-sm text-rax-elements-textSecondary">Net Score</div>
        </div>
      </div>

      {/* Sort */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-rax-elements-textPrimary">Your Components</h2>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="px-4 py-2 bg-rax-elements-background-depth-2 border border-rax-elements-borderColor rounded-lg text-rax-elements-textPrimary focus:outline-none focus:ring-2 focus:ring-accent-500"
        >
          <option value="recent">Most Recent</option>
          <option value="popular">Most Popular</option>
          <option value="top_rated">Top Rated</option>
        </select>
      </div>

      {/* Components Grid */}
      {loading ? (
        // Show beautiful skeleton grid while loading from database
        <ComponentGridSkeleton count={9} />
      ) : components.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-rax-elements-textSecondary">
          <div className="i-ph:package text-6xl mb-4 opacity-50" />
          <p className="text-lg">No components yet</p>
          <p className="text-sm mt-2">Upload your first component to get started</p>
          <button
            onClick={() => setShowUploadModal(true)}
            className="mt-4 px-6 py-2 bg-accent-500 hover:bg-accent-600 text-white rounded-lg transition-colors"
          >
            Upload Component
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {components.map((component) => (
            <div key={component.id} className="relative">
              {deletingId === component.id && (
                <div className="absolute inset-0 bg-black/50 backdrop-blur-sm rounded-lg flex items-center justify-center z-10">
                  <div className="i-svg-spinners:90-ring-with-bg text-white text-3xl animate-spin" />
                </div>
              )}
              <ComponentCard
                component={component}
                onSelect={() => {}}
                showActions
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      <ComponentUploadModal
        isOpen={showUploadModal}
        onClose={() => {
          setShowUploadModal(false);
          setEditingComponent(null);
        }}
        onSuccess={fetchComponents}
        editComponent={editingComponent}
      />
    </div>
  );
};

