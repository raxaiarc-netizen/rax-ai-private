#!/usr/bin/env node

/**
 * Verification script for imported project fixes
 *
 * This script verifies that all the necessary changes are in place
 * for the imported project loading fixes.
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Verifying Imported Project Fixes...\n');

let allChecksPassed = true;

// Helper function to check if file contains text
function fileContains(filePath, searchText, description) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const found = content.includes(searchText);

    if (found) {
      console.log(`✅ ${description}`);
    } else {
      console.log(`❌ ${description}`);
      console.log(`   File: ${filePath}`);
      console.log(`   Missing: ${searchText.substring(0, 50)}...`);
      allChecksPassed = false;
    }

    return found;
  } catch (error) {
    console.log(`❌ ${description}`);
    console.log(`   Error reading file: ${filePath}`);
    console.log(`   ${error.message}`);
    allChecksPassed = false;
    return false;
  }
}

// Check 1: Enhanced imported project detection
console.log('📋 Check 1: Enhanced Imported Project Detection');
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'const isImportedProject = chat && chat.messages && chat.messages.length === 0 && chat.project_id;',
  'Improved detection logic requires project_id'
);
console.log();

// Check 2: Project validation before loading
console.log('📋 Check 2: Project Validation');
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'console.log(`🔍 Validating imported project: ${currentProjectId}`);',
  'Validation logging added'
);
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'if (!project) {',
  'Checks if project exists'
);
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'if (!project.local_path) {',
  'Checks if local_path is set'
);
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'const pathExists = await (window as any).electronAPI.projectImport.validatePath(project.local_path);',
  'Validates path exists on filesystem'
);
console.log();

// Check 3: Better error messages
console.log('📋 Check 3: Enhanced Error Messages');
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'toast.info(\'Loading project files...\', { autoClose: 2000 });',
  'Shows loading toast'
);
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'toast.success(\'Project files loaded\', { autoClose: 2000 });',
  'Shows success toast'
);
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'const errorMessage = error instanceof Error ? error.message : \'Unknown error\';',
  'Extracts specific error message'
);
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  'toast.error(`Failed to load project: ${errorMessage}`, { autoClose: 5000 });',
  'Shows detailed error message'
);
console.log();

// Check 4: Race condition fix in Chat component
console.log('📋 Check 4: Race Condition Fix');
fileContains(
  'app/components/chat/Chat.client.tsx',
  'const [chatStarted, setChatStarted] = useState(() => {',
  'Uses lazy initializer for chatStarted'
);
fileContains(
  'app/components/chat/Chat.client.tsx',
  'if (currentProjectId && initialMessages.length === 0) {',
  'Checks for imported project condition'
);
console.log();

// Check 5: validatePath function added
console.log('📋 Check 5: Path Validation Function');
fileContains(
  'electron/main/services/projectImportService.ts',
  'static async validatePath(projectPath: string): Promise<boolean>',
  'validatePath method added to ProjectImportService'
);
fileContains(
  'electron/main/index.ts',
  'ipcMain.handle(\'projectImport:validatePath\'',
  'IPC handler registered for validatePath'
);
fileContains(
  'electron/preload/index.ts',
  'validatePath(path: string): Promise<boolean>;',
  'validatePath type definition added'
);
fileContains(
  'electron/preload/index.ts',
  'validatePath: (path: string) =>\n      ipcRenderer.invoke(\'projectImport:validatePath\', path)',
  'validatePath implementation added'
);
console.log();

// Check 6: projectId atom set before loading
console.log('📋 Check 6: Project ID Atom Order');
fileContains(
  'app/lib/persistence/useChatHistory.ts',
  '// Set the project ID atom so other components can use it BEFORE loading files',
  'Comment explaining order is important'
);
console.log();

// Check 7: showWorkbench set for imported projects
console.log('📋 Check 7: Workbench Visibility Fix');
fileContains(
  'app/components/chat/Chat.client.tsx',
  'workbenchStore.showWorkbench.set(true);',
  'Sets showWorkbench for imported projects'
);
fileContains(
  'app/components/chat/Chat.client.tsx',
  'workbenchStore.currentView.set(\'code\');',
  'Sets default view to code for imported projects'
);
fileContains(
  'app/components/chat/Chat.client.tsx',
  'const currentShowWorkbench = workbenchStore.showWorkbench.get();',
  'Checks current showWorkbench state before setting'
);
console.log();

// Summary
console.log('\n' + '='.repeat(60));
if (allChecksPassed) {
  console.log('✅ All checks passed! Imported project fixes are in place.');
  console.log('\n📝 Next steps:');
  console.log('   1. Build the project: npm run build');
  console.log('   2. Test importing a project');
  console.log('   3. Test opening an imported project');
  console.log('   4. Test error cases (moved directory, etc.)');
  process.exit(0);
} else {
  console.log('❌ Some checks failed. Please review the missing changes.');
  console.log('\n📝 See IMPORTED_PROJECT_FIXES.md for detailed information.');
  process.exit(1);
}
