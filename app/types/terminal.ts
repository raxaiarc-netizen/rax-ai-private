import type { Terminal as XTerm } from '@xterm/xterm';

// Use XTerm's interface for full compatibility
export interface ITerminal extends XTerm {
  // XTerm already provides all necessary methods
}
