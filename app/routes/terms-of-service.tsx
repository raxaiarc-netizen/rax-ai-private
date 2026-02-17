import type { MetaFunction } from '@remix-run/cloudflare';

export const meta: MetaFunction = () => {
  return [
    { title: 'Rax Terms of Service' },
    { name: 'description', content: 'Terms of Service for Rax AI - conditions regarding usage, code ownership, and platform liability' },
  ];
};

export default function TermsOfService() {
  return (
    <div className="min-h-screen bg-white text-gray-900 antialiased">
      <div className="max-w-[800px] mx-auto px-8 py-16">
        {/* Document Header */}
        <header className="border-b border-gray-200 pb-8 mb-12">
          <p className="text-sm font-mono text-teal-600 mb-2 tracking-widest uppercase">RAX_LEGAL_V1.0</p>
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4 tracking-tight">Terms of Service</h1>
          <p className="text-xl text-gray-500 font-light leading-relaxed">
            Conditions regarding the usage of the Rax-AI generation engine, generated code ownership, and platform
            liability.
          </p>
        </header>

        {/* Table of Contents */}
        <div className="bg-gray-50 p-6 rounded-lg mb-12 border border-gray-100">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">Agreement Sections</h4>
          <ul className="space-y-2 text-sm text-gray-700 font-medium">
            <li>
              <a href="#1-acceptance" className="hover:text-teal-600 hover:underline transition-colors">
                1. Acceptance of Terms
              </a>
            </li>
            <li>
              <a href="#2-services" className="hover:text-teal-600 hover:underline transition-colors">
                2. Description of Services
              </a>
            </li>
            <li>
              <a href="#3-ownership" className="hover:text-teal-600 hover:underline transition-colors">
                3. Intellectual Property & Code Ownership
              </a>
            </li>
            <li>
              <a href="#4-ai-disclaimer" className="hover:text-teal-600 hover:underline transition-colors">
                4. AI Accuracy Disclaimer
              </a>
            </li>
            <li>
              <a href="#5-conduct" className="hover:text-teal-600 hover:underline transition-colors">
                5. User Conduct & Restrictions
              </a>
            </li>
            <li>
              <a href="#6-liability" className="hover:text-teal-600 hover:underline transition-colors">
                6. Limitation of Liability
              </a>
            </li>
          </ul>
        </div>

        {/* Section 1 */}
        <section id="1-acceptance" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">1. Acceptance of Terms</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            By accessing or using the <strong>Rax-AI platform</strong> ("Rax," "we," "us," or "our"), you agree to be
            bound by these Terms of Service. If you do not agree to these terms, you may not access or use the "Hover &
            Swap" architecture or any associated generative services.
          </p>
          <p className="text-gray-700 leading-relaxed">
            We reserve the right to modify these terms at any time. Continued use of the platform after changes
            constitutes acceptance of the new terms.
          </p>
        </section>

        {/* Section 2 */}
        <section id="2-services" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">2. Description of Services</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Rax provides an AI-powered full-stack application generator. Our services include:
          </p>
          <ul className="list-disc list-inside space-y-2 text-gray-700">
            <li>
              <strong>Prompt-to-Code:</strong> Natural language processing to generate initial application scaffolding.
            </li>
            <li>
              <strong>Visual Editing:</strong> The "Hover & Swap" interface for component modification.
            </li>
            <li>
              <strong>Code Export:</strong> The ability to download source code in React, Vite, or Next.js formats.
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section id="3-ownership" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">3. Intellectual Property & Code Ownership</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            We believe in developer autonomy. The distinction between the <em>Tool</em> and the <em>Output</em> is
            defined as follows:
          </p>

          <h3 className="text-xl font-semibold text-gray-900 mb-3">3.1 Your Ownership (The Output)</h3>
          <p className="text-gray-700 leading-relaxed mb-4">
            You retain full ownership of the code exported from Rax. This includes the HTML, CSS, JavaScript, and asset
            structures generated by your specific prompts.
          </p>
          <div className="bg-teal-50 border-l-4 border-teal-500 p-4 my-6">
            <p className="text-teal-900 text-sm m-0">
              <strong>Commercial Rights:</strong> You are free to sell, license, or open-source the applications you
              build with Rax without owing royalties to Rax-AI.
            </p>
          </div>

          <h3 className="text-xl font-semibold text-gray-900 mb-3">3.2 Our Ownership (The Tool)</h3>
          <p className="text-gray-700 leading-relaxed">
            Rax-AI retains all rights to the underlying generation engine, the "Hover & Swap" interface, the proprietary
            component library, and the AI models used to interpret prompts.
          </p>
        </section>

        {/* Section 4 */}
        <section id="4-ai-disclaimer" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">4. AI Accuracy Disclaimer</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Rax utilizes advanced Large Language Models (LLMs) to write code. While we strive for accuracy, AI is
            probabilistic, not deterministic.
          </p>

          <blockquote className="border-l-4 border-teal-500 pl-4 py-2 my-6 bg-gray-50 italic text-gray-600">
            <p>
              "The code is provided 'as is'. You are responsible for reviewing, testing, and securing any code generated
              by Rax before deploying it to a production environment."
            </p>
          </blockquote>

          <p className="text-gray-700 leading-relaxed mb-4">We do not guarantee that generated code will be:</p>
          <ol className="list-decimal list-inside space-y-2 text-gray-700">
            <li>Free of bugs or syntax errors.</li>
            <li>Fully compliant with all accessibility standards (WCAG).</li>
            <li>Free from security vulnerabilities.</li>
          </ol>
        </section>

        {/* Section 5 */}
        <section id="5-conduct" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">5. User Conduct & Restrictions</h2>
          <p className="text-gray-700 leading-relaxed mb-4">You agree not to use Rax to generate applications that:</p>
          <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
            <li>Facilitate illegal activities or promote hate speech.</li>
            <li>Phish for sensitive user data or distribute malware.</li>
            <li>Attempt to reverse-engineer the Rax generation API.</li>
          </ul>
          <p className="text-gray-700 leading-relaxed">
            <strong>Fair Use:</strong> Excessive automated scraping or API abuse that degrades performance for other
            users may result in temporary or permanent account suspension.
          </p>
        </section>

        {/* Section 6 */}
        <section id="6-liability" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">6. Limitation of Liability</h2>
          <div className="bg-gray-900 text-gray-200 p-6 rounded-md font-mono text-sm mb-6">
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, RAX-AI SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL,
            CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS OR REVENUES.
          </div>
          <p className="text-gray-700 leading-relaxed">
            Our total liability for any claim arising out of or relating to these Terms or our Services is limited to
            the amount you paid us to use the Services.
          </p>
        </section>

        <hr className="my-12 border-gray-200" />

        <footer className="text-sm text-gray-500 font-mono flex flex-col md:flex-row justify-between">
          <p>Last Updated: January 2026 &bull; Rax Legal Dept</p>
          <p className="mt-2 md:mt-0">
            <a href="mailto:support@rax.ai" className="hover:text-teal-600 underline">
              Contact Support
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
