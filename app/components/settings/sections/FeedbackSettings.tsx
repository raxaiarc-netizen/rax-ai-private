export function FeedbackSettings() {
  return (
    <div className="space-y-6 max-w-2xl pb-8">
      <div>
        <h3 className="text-lg font-semibold text-white mb-2">Send us your feedback</h3>
        <p className="text-sm text-gray-400">
          We'd love to hear your thoughts, suggestions, or issues you're experiencing.
        </p>
      </div>

      {/* Coming Soon Message */}
      <div className="mt-8 bg-[#0f0f0f] border border-gray-700 rounded-lg p-8 text-center">
        <div className="flex flex-col items-center gap-4">
          <span className="i-ph:wrench w-12 h-12 text-gray-500" />
          <div>
            <h4 className="text-lg font-medium text-white mb-2">Coming Soon</h4>
            <p className="text-sm text-gray-400">
              We're working on building a better feedback experience. Stay tuned!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
