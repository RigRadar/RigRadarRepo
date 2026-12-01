import { useState } from "react";
import usePageTitle from "../hooks/usePageTitle";

const EXAMPLES = [
  "I need a gaming graphics card under €400.",
  "Recommend a CPU for gaming and multitasking.",
  "I want 32GB of RAM for my PC.",
];

export default function Recommend() {
  usePageTitle("AI Recommendation");

  const [prompt, setPrompt] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setSubmitted(true);

    // TODO: Connect to the AI recommendation API
  };

  const chooseExample = (text) => {
    setPrompt(text);
    setSubmitted(false);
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
            autoComplete="off"
            aria-describedby="recommendation-help"
            onChange={(e) => {
              setPrompt(e.target.value);
              setSubmitted(false);
            }}
            placeholder="e.g. I need a gaming GPU under €400"
            className="flex-1 min-w-0 border border-gray-400 rounded-lg px-4 py-3 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <button
            type="submit"
            disabled={!prompt.trim()}
            className="px-6 py-3 min-h-[44px] rounded-lg bg-blue-700 text-white font-medium hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Get recommendation
          </button>
        </div>

        <p id="recommendation-help" className="mt-2 text-sm text-gray-600">
          Describe the part, what you will use it for and your budget.
        </p>
      </form>

      {/* Announced to screen readers when the user submits */}
      <p role="status" className="mt-4 text-sm font-medium text-gray-900">
        {submitted
          ? "Your request was not sent, because the recommendation service is not connected yet."
          : ""}
      </p>

      <div className="mt-6 text-sm text-gray-600">
        <p className="font-medium mb-2">
          Example searches (select one to use it):
        </p>
        <ul className="list-disc pl-5 space-y-1">
          {EXAMPLES.map((text) => (
            <li key={text}>
              <button
                type="button"
                onClick={() => chooseExample(text)}
                className="text-left text-blue-800 underline hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded"
              >
                {text}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="text-sm text-gray-600 text-center mt-8">
        AI recommendations will be available once the recommendation
        service is connected.
      </p>
    </div>
  );
}
