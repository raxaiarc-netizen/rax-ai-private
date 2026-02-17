import { memo } from 'react';
import { TerminalTabs } from './terminal/TerminalTabs';

interface TerminalViewProps {
  onTerminalReady?: () => void;
}

export const TerminalView = memo(({ onTerminalReady }: TerminalViewProps) => {
  return (
    <div className="h-full w-full flex flex-col bg-rax-elements-background-depth-2">
      <TerminalTabs onTerminalReady={onTerminalReady} />
    </div>
  );
});
