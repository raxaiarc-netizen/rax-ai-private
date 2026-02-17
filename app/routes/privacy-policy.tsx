import type { MetaFunction } from '@remix-run/cloudflare';

export const meta: MetaFunction = () => {
  return [
    { title: 'Rax Privacy Policy' },
    { name: 'description', content: 'Privacy Policy for Rax AI - how we handle your personal information, generated projects, and input data' },
  ];
};

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-white text-gray-900 antialiased">
      <div className="max-w-[800px] mx-auto px-8 py-16">
        {/* Document Header */}
        <header className="border-b border-gray-200 pb-8 mb-12">
          <p className="text-sm font-mono text-teal-600 mb-2 tracking-widest uppercase">RAX_PRIVACY_V1.0</p>
          <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4 tracking-tight">Privacy Policy</h1>
          <p className="text-xl text-gray-500 font-light leading-relaxed">
            Transparency regarding how Rax-AI handles your personal information, generated projects, and input data.
          </p>
        </header>

        {/* Table of Contents */}
        <div className="bg-gray-50 p-6 rounded-lg mb-12 border border-gray-100">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">Policy Sections</h4>
          <ul className="space-y-2 text-sm text-gray-700 font-medium">
            <li>
              <a href="#1-info-collection" className="hover:text-teal-600 hover:underline transition-colors">
                1. Information We Collect
              </a>
            </li>
            <li>
              <a href="#2-input-handling" className="hover:text-teal-600 hover:underline transition-colors">
                2. How We Handle Your Prompts
              </a>
            </li>
            <li>
              <a href="#3-usage" className="hover:text-teal-600 hover:underline transition-colors">
                3. How We Use Your Data
              </a>
            </li>
            <li>
              <a href="#4-cookies" className="hover:text-teal-600 hover:underline transition-colors">
                4. Cookies & Tracking
              </a>
            </li>
            <li>
              <a href="#5-security" className="hover:text-teal-600 hover:underline transition-colors">
                5. Data Security
              </a>
            </li>
            <li>
              <a href="#6-rights" className="hover:text-teal-600 hover:underline transition-colors">
                6. Your Rights
              </a>
            </li>
          </ul>
        </div>

        {/* Section 1 */}
        <section id="1-info-collection" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">1. Information We Collect</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            To provide the Rax-AI generation service, we collect information in two primary categories:{' '}
            <strong>Account Information</strong> and <strong>Usage Data</strong>.
          </p>
          <ul className="list-disc list-inside space-y-2 text-gray-700">
            <li>
              <strong>Account Information:</strong> When you sign up, we collect identifiers such as your name, email
              address, and billing information (processed via secure third-party payment providers).
            </li>
            <li>
              <strong>Usage Data:</strong> We collect technical data regarding your device, browser type, IP address,
              and interaction logs within the "Hover & Swap" interface to improve system performance.
            </li>
          </ul>
        </section>

        {/* Section 2 */}
        <section id="2-input-handling" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">2. How We Handle Your Prompts</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            We understand that your app ideas and prompt inputs are your intellectual property. Our policy regarding{' '}
            <strong>Input Data</strong> (prompts, code descriptions, and component selections) is strictly defined:
          </p>

          <div className="bg-teal-50 border-l-4 border-teal-500 p-4 my-6">
            <p className="text-teal-900 text-sm m-0">
              <strong>Training Disclosure:</strong> By default, we <u>do not</u> use your private prompts or generated
              code to train our public foundational models. Your projects remain isolated within your workspace.
            </p>
          </div>

          <p className="text-gray-700 leading-relaxed">
            Input data is temporarily processed by our inference engine to generate the requested output and is cached
            for a limited time to allow for "Undo/Redo" functionality within the editor.
          </p>
        </section>

        {/* Section 3 */}
        <section id="3-usage" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">3. How We Use Your Data</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            We use the collected information for the following specific purposes:
          </p>
          <ol className="list-decimal list-inside space-y-2 text-gray-700">
            <li>
              <strong>Service Provision:</strong> To authenticate your access and render the Rax interface.
            </li>
            <li>
              <strong>Communication:</strong> To send transactional emails (password resets, billing receipts) and, with
              your consent, product updates.
            </li>
            <li>
              <strong>Security:</strong> To detect and prevent fraud, abuse, or security incidents.
            </li>
          </ol>
        </section>

        {/* Section 4 */}
        <section id="4-cookies" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">4. Cookies & Tracking Technologies</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Rax uses cookies and local storage to maintain your session state (keeping you logged in) and to remember
            your interface preferences (e.g., Dark Mode settings).
          </p>
          <p className="text-gray-700 leading-relaxed">
            You may disable cookies through your browser settings, but please note that the "Hover & Swap" editor
            requires local storage to function correctly. Disabling these technologies will render the core application
            unusable.
          </p>
        </section>

        {/* Section 5 */}
        <section id="5-security" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">5. Data Security</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            We implement industry-standard security measures to protect your data, including:
          </p>
          <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
            <li>
              <strong>Encryption in Transit:</strong> All data exchanged between your browser and Rax servers is
              encrypted via TLS 1.3.
            </li>
            <li>
              <strong>Encryption at Rest:</strong> Project files and user databases are encrypted using AES-256
              standards.
            </li>
          </ul>
          <blockquote className="border-l-4 border-teal-500 pl-4 py-2 my-6 bg-gray-50 italic text-gray-600">
            <p>
              "While we work tirelessly to protect your data, no transmission over the internet is completely secure.
              You use the service at your own risk."
            </p>
          </blockquote>
        </section>

        {/* Section 6 */}
        <section id="6-rights" className="mb-12">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">6. Your Rights</h2>
          <p className="text-gray-700 leading-relaxed">
            Depending on your location, you may have specific rights regarding your personal information, including the
            right to access, correct, or delete your data.
          </p>
        </section>

        <hr className="my-12 border-gray-200" />

        <footer className="text-sm text-gray-500 font-mono flex flex-col md:flex-row justify-between">
          <p>Last Updated: January 2026 &bull; Rax Legal Dept</p>
          <p className="mt-2 md:mt-0">
            <a href="/terms-of-service" className="hover:text-teal-600 underline mr-4">
              Terms of Service
            </a>
            <a href="mailto:support@rax.ai" className="hover:text-teal-600 underline">
              Contact Support
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
