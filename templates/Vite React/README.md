# ⚡ Ultra-Fast Vite + React + TypeScript Starter

A blazingly fast React template optimized for WebContainer and AI coding assistants.

## 🚀 Why This is Fast

### 1. **Minimal Dependencies (9 total)**
- ✅ Only 2 runtime deps: `react`, `react-dom`
- ✅ Only 7 dev deps (no ESLint, no extra UI libs)
- ✅ **Installs in 3-5 seconds** vs 3-4 minutes

### 2. **Locked Versions (No `^` ranges)**
- Uses exact versions to ensure consistent, fast installs
- No version resolution needed
- WebContainer can cache precisely

### 3. **`.npmrc` Optimizations**
- `prefer-offline=true` - Uses cache first
- `audit=false` - Skips security audit (faster)
- `fund=false` - Skips funding messages
- Optimized for npm

### 4. **Removed Heavy Packages**
- ❌ No ESLint (saves ~50 packages)
- ❌ No Supabase (save time, add when needed)
- ❌ No lucide-react (use inline SVGs or add later)

## 📦 Quick Start

```bash
npm install     # Fast! (~3-5 seconds)
npm run dev     # Start dev server
```

## 🎯 What's Included

- ⚛️ React 18.3.1
- ⚡ Vite 5.4.2
- 📘 TypeScript 5.5.3
- 🎨 Tailwind CSS 3.4.1
- 🔥 Hot Module Replacement (HMR)

## 💡 Tips for AI Coding Assistants

When using Rax or other AI agents:

1. **Don't reinstall unnecessarily**
   ```
   "Don't run npm install, dependencies are already installed"
   ```

2. **Add packages only when needed**
   ```bash
   npm install package-name
   ```

3. **Keep it minimal** - Less is more in WebContainer!

## 🔧 Adding Common Libraries

```bash
# Icons
npm install lucide-react

# State Management
npm install zustand

# Routing
npm install react-router-dom

# Backend/Database
npm install @supabase/supabase-js
```

## 📝 Performance Stats

**This Template:**
- Total packages: ~140-160
- Install time: 3-5 seconds (cached)
- First install: 15-30 seconds

**Typical React Template:**
- Total packages: 300-500+
- Install time: 1-2 minutes (cached)
- First install: 3-5 minutes

## 🎨 Project Structure

```
├── src/
│   ├── App.tsx          # Main app component
│   ├── main.tsx         # Entry point
│   └── index.css        # Tailwind imports
├── .npmrc               # npm speed optimizations
├── package.json         # Minimal deps, exact versions
├── vite.config.ts       # Vite configuration
└── tailwind.config.js   # Tailwind setup
```

## 🚀 Deployment

```bash
npm run build    # Creates dist/ folder
npm run preview  # Preview production build
```

Deploy to:
- Vercel
- Netlify
- Cloudflare Pages
- GitHub Pages

---

**Built for speed. Built for AI. Built for you.** ⚡
