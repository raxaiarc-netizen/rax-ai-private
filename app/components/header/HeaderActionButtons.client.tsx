import { useStore } from '@nanostores/react';
import { workbenchStore, type WorkbenchViewType } from '~/lib/stores/workbench';
import { PublishButton } from '~/components/workbench/PublishButton';
import { AnimatedMenuSlider, type AnimatedMenuOptions } from '~/components/ui/AnimatedMenuSlider';

interface HeaderActionButtonsProps {
  chatStarted: boolean;
}

const sliderOptions: AnimatedMenuOptions<WorkbenchViewType> = {
  left: {
    value: 'terminal',
    text: 'Terminal',
    icon: 'i-ph:terminal-window',
  },
  middle: {
    value: 'code',
    text: 'Code',
    icon: 'i-ph:code',
  },
  right: {
    value: 'preview',
    text: 'Preview',
    icon: 'i-ph:browser',
  },
};

export function HeaderActionButtons({ chatStarted }: HeaderActionButtonsProps) {
  const selectedView = useStore(workbenchStore.currentView);
  const showWorkbench = useStore(workbenchStore.showWorkbench);

  const setSelectedView = (view: WorkbenchViewType) => {
    workbenchStore.currentView.set(view);
  };

  // Debug logging to track button visibility - using explicit string concatenation
  console.log('[HeaderActionButtons] chatStarted:', chatStarted, 'showWorkbench:', showWorkbench, 'willRender:', chatStarted && showWorkbench);

  // Only show buttons when chat has started AND workbench is visible
  if (!chatStarted || !showWorkbench) {
    console.log('[HeaderActionButtons] NOT RENDERING - returning null');
    return null;
  }

  console.log('[HeaderActionButtons] RENDERING BUTTONS!');

  return (
    <div className="flex items-center gap-2">
      {/* Animated Menu Slider */}
      <AnimatedMenuSlider selected={selectedView} options={sliderOptions} setSelected={setSelectedView} />
      {/* Publish Button */}
      <PublishButton />
    </div>
  );
}

