import type { MetaFunction } from '@remix-run/cloudflare';

export const meta: MetaFunction = () => {
  return [
    { title: 'Rax Documentation' },
    { name: 'description', content: 'Technical documentation for Rax AI - the AI-driven full stack generation engine' },
  ];
};

export default function Documentation() {
  return (
    <div className="min-h-screen bg-white text-gray-900 antialiased">
      <div className="max-w-[800px] mx-auto px-8 py-16">
        {/* Document Header */}
        <header className="border-b border-gray-200 pb-8 mb-12">
          <p className="text-sm font-mono text-teal-600 mb-2 tracking-widest uppercase">RAX_MANUAL_V1.0</p>
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4 tracking-tight">Rax-AI</h1>
          <p className="text-xl text-gray-500 font-light leading-relaxed">
            Technical documentation for the AI-driven full stack generation engine featuring "Hover & Swap" architecture.
          </p>
        </header>

        {/* Table of Contents */}
        <div className="bg-gray-50 p-6 rounded-lg mb-12 border border-gray-100">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">Table of Contents</h4>
          <ul className="space-y-2 text-sm text-gray-700 font-medium">
            <li>
              <a href="#1-introduction" className="hover:text-teal-600 hover:underline transition-colors">
                1. Introduction
              </a>
            </li>
            <li>
              <a href="#2-core-concept" className="hover:text-teal-600 hover:underline transition-colors">
                2. Core Concept: The Loop Breaker
              </a>
            </li>
            <li>
              <a href="#3-getting-started" className="hover:text-teal-600 hover:underline transition-colors">
                3. Getting Started
              </a>
            </li>
            <li>
              <a href="#4-workflow" className="hover:text-teal-600 hover:underline transition-colors">
                4. The Hover & Swap Workflow
              </a>
            </li>
            <li>
              <a href="#5-export" className="hover:text-teal-600 hover:underline transition-colors">
                5. Export & Deployment
              </a>
            </li>
          </ul>
        </div>

        {/* Section 1 */}
        <section id="1-introduction" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">1. Introduction</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            <strong>Rax</strong> is a full-stack application generator designed to bridge the gap between prompt-based
            creation and granular UI control. Unlike traditional AI coding assistants that require iterative text
            prompting to refine visual elements, Rax implements a visual selection model.
          </p>
          <p className="text-gray-700 leading-relaxed">
            The primary goal is to eliminate "prompt fatigue"—the exhaustion users feel when trying to describe visual
            changes using text—by allowing direct manipulation of the component tree through a graphical interface.
          </p>
        </section>

        {/* Section 2 */}
        <section id="2-core-concept" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">2. Core Concept: The Loop Breaker</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Standard AI development follows a cycle: <code className="bg-gray-100 px-2 py-1 rounded text-sm">Prompt → Generate → Critique → Re-prompt</code>. Rax alters this flow significantly. The AI handles the heavy
            lifting of logic, database connections, and initial layout structure, while the user handles aesthetic
            refinement through direct selection.
          </p>
          <blockquote className="border-l-4 border-teal-500 pl-4 py-2 my-6 bg-gray-50 italic text-gray-600">
            <p>"Don't ask the AI to move the button to the left. Just click the 'Left Aligned' component variant."</p>
          </blockquote>
        </section>

        {/* Section 3 */}
        <section id="3-getting-started" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">3. Getting Started</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            To begin a new project, the system requires a high-level architectural prompt. Rax is optimized for natural
            language processing, specifically focusing on business requirements rather than design specifics.
          </p>

          <h3 className="text-xl font-semibold text-gray-900 mb-3">Basic Prompt Structure</h3>
          <pre className="bg-gray-100 p-4 rounded-md font-mono text-sm mb-4 overflow-x-auto">
            <code>Create a [Type of App] for [Target Audience] that features [Key Capabilities].</code>
          </pre>

          <p className="text-gray-700 leading-relaxed mb-3">
            <strong>Example Prompt:</strong>
          </p>
          <div className="bg-gray-900 text-gray-200 p-4 rounded-md font-mono text-sm mb-6">
            Create a marketplace for vintage watches where users can bid in real-time. Include a dashboard for sellers
            to track inventory and a dark-mode landing page.
          </div>
          <p className="text-gray-700 leading-relaxed">
            Once submitted, the Rax Engine generates a fully functional v1.0 of the application in approximately 30-60
            seconds.
          </p>
        </section>

        {/* Section 4 */}
        <section id="4-workflow" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">4. The Hover & Swap Workflow</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Once the initial build is complete, the interface enters <strong>Edit Mode</strong>. This is the distinct
            feature of the Rax environment.
          </p>

          <h3 className="text-xl font-semibold text-gray-900 mb-3">Operational Steps</h3>
          <ol className="list-decimal list-inside space-y-3 text-gray-700 mb-6">
            <li>
              <strong>Isolation:</strong> As the mouse cursor moves over the application preview, individual DOM
              elements (Components) are highlighted with a border.
            </li>
            <li>
              <strong>Selection:</strong> Clicking a highlighted component freezes the state and opens the{' '}
              <em>Variant Drawer</em>.
            </li>
            <li>
              <strong>Replacement:</strong> The drawer presents pre-generated variations of that specific component
              (e.g., different navbars, cards, or hero sections). Selecting one instantly injects the new code into the
              project.
            </li>
          </ol>

          {/* Visual Diagram */}
          <figure className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center my-8">
            <div className="flex flex-col items-center justify-center gap-4 text-gray-400 text-sm">
              <div className="border-2 border-dashed border-teal-400 bg-white p-3 rounded w-48 text-teal-600 font-bold">
                Hovered Component
              </div>
              <div className="text-xs">↓ (Click triggers drawer)</div>
              <div className="flex gap-2 opacity-70">
                <div className="bg-white border border-gray-300 p-2 rounded w-16 h-8"></div>
                <div className="bg-teal-50 border border-teal-200 p-2 rounded w-16 h-8"></div>
                <div className="bg-white border border-gray-300 p-2 rounded w-16 h-8"></div>
              </div>
              <figcaption className="mt-4 font-mono text-xs text-gray-500">
                Figure 1: Conceptual flow of the Component Replacement Engine
              </figcaption>
            </div>
          </figure>
        </section>

        {/* Section 5 */}
        <section id="5-export" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">5. Export & Deployment</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Rax applications are "ejectable" by default. You are not locked into the platform. At any point, the
            generated code can be downloaded as a standard repository.
          </p>
          <ul className="list-disc list-inside space-y-2 text-gray-700">
            <li>
              <strong>HTML/CSS Bundle:</strong> Best for static sites and landing pages.
            </li>
            <li>
              <strong>React + Vite:</strong> Best for Single Page Applications (SPAs).
            </li>
            <li>
              <strong>Next.js:</strong> Best for full-stack apps requiring Server Side Rendering (SSR) and SEO.
            </li>
          </ul>
        </section>

        <hr className="my-12 border-gray-200" />

        <footer className="text-sm text-gray-500 font-mono">
          <p>Last Updated: January 2026 &bull; Rax Documentation &bull; Version 1.0.4</p>
        </footer>
      </div>
    </div>
  );
}
