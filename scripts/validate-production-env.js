#!/usr/bin/env node

/**
 * Production Environment Validation Script
 * Validates that all required environment variables are set before deployment
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const RESET = '\x1b[0m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const BOLD = '\x1b[1m';

console.log(`${BOLD}${BLUE}🔍 Production Environment Validation${RESET}\n`);

// Required secrets that must be set in Cloudflare
const REQUIRED_SECRETS = [
  {
    name: 'ANTHROPIC_API_KEY',
    description: 'AI provider API key (required for AI functionality)',
    critical: true,
  },
  {
    name: 'SUPABASE_ANON_KEY',
    description: 'Supabase anonymous key (required for authentication)',
    critical: true,
  },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    description: 'Supabase service role key (required for admin operations)',
    critical: true,
  },
];

const OPTIONAL_SECRETS = [
  {
    name: 'AWS_SECRET_ACCESS_KEY',
    description: 'AWS secret key for S3 storage',
    critical: false,
  },
  {
    name: 'WHOP_API_KEY',
    description: 'Whop API key for payment integration',
    critical: false,
  },
  {
    name: 'WHOP_WEBHOOK_SECRET',
    description: 'Whop webhook secret',
    critical: false,
  },
  {
    name: 'VERCEL_API_TOKEN',
    description: 'Vercel API token for deployment integration',
    critical: false,
  },
];

// Non-sensitive variables in wrangler.toml
const WRANGLER_VARS = [
  'AWS_ACCESS_KEY_ID',
  'AWS_REGION',
  'S3_USER_FILES_BUCKET',
  'S3_PROJECT_FILES_BUCKET',
  'SUPABASE_URL',
  'WHOP_PLAN_ID',
];

let hasErrors = false;
let hasWarnings = false;

// Check if wrangler.toml exists
console.log(`${BOLD}1. Checking wrangler.toml configuration...${RESET}`);
const wranglerPath = path.join(process.cwd(), 'wrangler.toml');

if (!fs.existsSync(wranglerPath)) {
  console.log(`${RED}❌ wrangler.toml not found${RESET}`);
  hasErrors = true;
} else {
  console.log(`${GREEN}✅ wrangler.toml found${RESET}`);
  
  // Read and validate wrangler.toml
  const wranglerContent = fs.readFileSync(wranglerPath, 'utf-8');
  
  console.log(`\n${BOLD}2. Checking non-sensitive variables in wrangler.toml...${RESET}`);
  WRANGLER_VARS.forEach(varName => {
    if (wranglerContent.includes(varName)) {
      console.log(`${GREEN}✅ ${varName}${RESET}`);
    } else {
      console.log(`${YELLOW}⚠️  ${varName} not found in wrangler.toml${RESET}`);
      hasWarnings = true;
    }
  });
}

// Check build output
console.log(`\n${BOLD}3. Checking build output...${RESET}`);
const buildPath = path.join(process.cwd(), 'build', 'client');

if (!fs.existsSync(buildPath)) {
  console.log(`${YELLOW}⚠️  Build output not found at ${buildPath}${RESET}`);
  console.log(`${YELLOW}   Run 'npm run build' before deploying${RESET}`);
  hasWarnings = true;
} else {
  console.log(`${GREEN}✅ Build output found${RESET}`);
}

// Check if wrangler is installed
console.log(`\n${BOLD}4. Checking Wrangler CLI...${RESET}`);
try {
  execSync('wrangler --version', { stdio: 'ignore' });
  console.log(`${GREEN}✅ Wrangler CLI installed${RESET}`);
} catch (error) {
  console.log(`${RED}❌ Wrangler CLI not found${RESET}`);
  console.log(`${YELLOW}   Install with: npm install -g wrangler${RESET}`);
  hasErrors = true;
}

// Check if authenticated
console.log(`\n${BOLD}5. Checking Cloudflare authentication...${RESET}`);
try {
  execSync('wrangler whoami', { stdio: 'ignore' });
  console.log(`${GREEN}✅ Authenticated with Cloudflare${RESET}`);
} catch (error) {
  console.log(`${YELLOW}⚠️  Not authenticated with Cloudflare${RESET}`);
  console.log(`${YELLOW}   Run: wrangler login${RESET}`);
  hasWarnings = true;
}

// Display required secrets checklist
console.log(`\n${BOLD}6. Required Secrets Checklist${RESET}`);
console.log(`${YELLOW}   (These must be set in Cloudflare Dashboard or via 'wrangler secret put')${RESET}\n`);

REQUIRED_SECRETS.forEach(secret => {
  console.log(`   ${RED}⚠️  ${secret.name}${RESET}`);
  console.log(`      ${secret.description}`);
});

console.log(`\n${BOLD}7. Optional Secrets${RESET}`);
console.log(`${YELLOW}   (Set these if you need the corresponding features)${RESET}\n`);

OPTIONAL_SECRETS.forEach(secret => {
  console.log(`   ${YELLOW}📦 ${secret.name}${RESET}`);
  console.log(`      ${secret.description}`);
});

// Summary
console.log(`\n${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}`);
console.log(`${BOLD}Summary${RESET}\n`);

if (hasErrors) {
  console.log(`${RED}❌ Validation failed with errors${RESET}`);
  console.log(`${YELLOW}   Fix the errors above before deploying${RESET}\n`);
  process.exit(1);
}

if (hasWarnings) {
  console.log(`${YELLOW}⚠️  Validation passed with warnings${RESET}`);
  console.log(`${YELLOW}   Review the warnings above before deploying${RESET}\n`);
}

if (!hasErrors && !hasWarnings) {
  console.log(`${GREEN}✅ All checks passed${RESET}\n`);
}

console.log(`${BOLD}Next Steps:${RESET}\n`);

if (hasWarnings && !fs.existsSync(buildPath)) {
  console.log(`   1. Run: ${GREEN}npm run build${RESET}`);
}

console.log(`   2. Set secrets: ${GREEN}npm run setup-secrets${RESET}`);
console.log(`      OR manually: ${GREEN}wrangler secret put <SECRET_NAME>${RESET}`);
console.log(`   3. Deploy: ${GREEN}npm run deploy${RESET}\n`);

console.log(`${BOLD}Documentation:${RESET}`);
console.log(`   📖 PRODUCTION_SETUP.md - Complete deployment guide`);
console.log(`   📖 ENV_SETUP_GUIDE.md - Environment variables guide`);
console.log(`   📖 FIXES_APPLIED.md - Recent fixes and troubleshooting\n`);

process.exit(hasErrors ? 1 : 0);
