
import { useState } from "react";

export default function Recommend() {
  const [prompt, setPrompt] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();

    // TODO: Connect to the AI recommendation API
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold mb-3">
          AI Recommendation
        </h1>

        <p className="text-gray-600">
          Tell us what PC components you need, and let AI
          help you find suitable options.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="w-full">
        <label
          htmlFor="recommendation-prompt"
          className="block text-sm font-medium mb-2"
        >
          What are you looking for?
        </label>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            id="recommendation-prompt"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. I need a gaming GPU under €400"
            className="flex-1 min-w-0 border border-gray-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button
            type="submit"
            disabled={!prompt.trim()}
            className="px-6 py-3 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Search
          </button>
        </div>
      </form>

      <div className="mt-6 text-sm text-gray-500">
        <p className="font-medium mb-2">Example searches:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li>I need a gaming graphics card under €400.</li>
          <li>Recommend a CPU for gaming and multitasking.</li>
          <li>I want 32GB of RAM for my PC.</li>
        </ul>
      </div>

      <p className="text-xs text-gray-400 text-center mt-8">
        AI recommendations will be available once the recommendation
        service is connected.
      </p>
    </div>
  );
}
