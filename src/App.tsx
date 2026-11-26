import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { EngineeredPromptResult } from "./types";
import { useAudioRecorder } from "./useAudioRecorder";

interface HealthStatus {
  ok: boolean;
  hasApiKey: boolean;
  model: string;
}

const EXAMPLE_INPUTS = [
  {
    label: "Voice ramble: blog post",
    text: "um okay so like I need a prompt that writes a blog post about why remote teams struggle with async communication, you know, not too boring, maybe like for engineering managers, and give me a table at the end of tools or something",
  },
  {
    label: "Messy bug triage",
    text: "take customer support tickets that are super messy and figure out if its a billing issue, login bug, or feature request and output json so our backend can route it, don't make up fields",
  },
  {
    label: "SQL helper",
    text: "help me write postgres queries from plain english questions about our orders and users tables, warn me if the query is slow or destructive",
  },
];

export default function App() {
  const [rawInput, setRawInput] = useState("");
  const [inputCleaned, setInputCleaned] = useState(false);
  const [result, setResult] = useState<EngineeredPromptResult | null>(null);
  const [resultStage, setResultStage] = useState<"draft" | "final">("draft");
  const [clarificationAnswers, setClarificationAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState<"clean" | "draft" | "final" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data: HealthStatus) => setHealth(data))
      .catch(() => setHealth(null));
  }, []);

  const {
    isSupported,
    isRecording: isListening,
    isTranscribing,
    micError: speechError,
    start,
    stop,
  } = useAudioRecorder((finalText) => {
    setRawInput((prev) => (prev.trim() ? `${prev.trim()} ${finalText}` : finalText));
    setInputCleaned(false);
    setResult(null);
    setClarificationAnswers({});
    setFeedback("");
  });

  function resetResult() {
    setResult(null);
    setResultStage("draft");
    setClarificationAnswers({});
    setFeedback("");
  }

  function handleInputChange(value: string) {
    setRawInput(value);
    setInputCleaned(false);
    resetResult();
  }

  async function cleanInput() {
    if (!rawInput.trim()) return;
    if (isListening) stop();

    setLoading(true);
    setLoadingStage("clean");
    setError(null);
    try {
      const response = await fetch("/api/clean", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawInput }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Could not clean the input.");
      }
      if (typeof data.cleanedInput !== "string" || !data.cleanedInput.trim()) {
        throw new Error("The cleanup service returned empty text.");
      }
      setRawInput(data.cleanedInput);
      setInputCleaned(true);
      resetResult();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clean the input.");
    } finally {
      setLoading(false);
      setLoadingStage(null);
    }
  }

  async function runEngineer(withClarifications: boolean) {
    if (!rawInput.trim() || !inputCleaned) return;
    if (isListening) stop();

    setLoading(true);
    setLoadingStage(withClarifications ? "final" : "draft");
    setError(null);
    setCopied(false);

    const clarifications = [
      withClarifications && result
        ? result.clarifications
            .map((c) => ({
              question: c.question,
              answer: (clarificationAnswers[c.id] ?? "").trim(),
            }))
            .filter((c) => c.answer.length > 0)
        : [],
      ...(withClarifications && feedback.trim()
        ? [{ question: "Additional user feedback", answer: feedback.trim() }]
        : []),
    ].flat();

    try {
      const response = await fetch("/api/engineer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawInput, clarifications }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Request failed");
      }

      const engineeredResult = data as EngineeredPromptResult;
      setResult(engineeredResult);
      setResultStage(withClarifications ? "final" : "draft");
      if (!withClarifications && engineeredResult.cleanedInput.trim()) {
        setRawInput(engineeredResult.cleanedInput);
      }
      setClarificationAnswers({});
      setFeedback("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
      setLoadingStage(null);
    }
  }

  async function handleCopy() {
    if (!result?.fullCompiledPrompt) return;
    await navigator.clipboard.writeText(result.fullCompiledPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleClear() {
    if (isListening) stop();
    setRawInput("");
    setInputCleaned(false);
    setResult(null);
    setResultStage("draft");
    setClarificationAnswers({});
    setFeedback("");
    setError(null);
  }

  const hasAnsweredClarifications =
    result?.clarifications.some((c) => (clarificationAnswers[c.id] ?? "").trim().length > 0) ??
    false;
  const hasFinalInput = hasAnsweredClarifications || feedback.trim().length > 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Sparkles size={20} />
          </div>
          <div>
            <h1>Prompt Guru</h1>
            <p>Clean up your words, review a first draft, then refine it with your input</p>
          </div>
        </div>

        <div className="status-pill">
          <span className={`status-dot ${health?.hasApiKey ? "ok" : "warn"}`} />
          {health
            ? health.hasApiKey
              ? `Ready · ${health.model}`
              : "Missing GEMINI_API_KEY in .env"
            : "Checking API..."}
        </div>
      </header>

      <main className="layout">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Wand2 size={17} /> {inputCleaned ? "Cleaned Input" : "Your Words"}
            </h2>
            {rawInput && (
              <button type="button" className="btn" onClick={handleClear} disabled={loading}>
                <Trash2 size={14} /> Clear
              </button>
            )}
          </div>

          <div className="examples">
            {EXAMPLE_INPUTS.map((ex) => (
              <button
                key={ex.label}
                type="button"
                className="chip"
                onClick={() => handleInputChange(ex.text)}
                disabled={loading}
              >
                {ex.label}
              </button>
            ))}
          </div>

          <textarea
            className="input-box"
            placeholder="Paste or dictate your rough ideas, requirements, or notes..."
            value={rawInput}
            onChange={(e) => handleInputChange(e.target.value)}
            disabled={loading}
          />
          <div className="input-hint">
            {inputCleaned
              ? "Review and edit the cleaned words, then create your first draft."
              : "First, filler words and accidental repetitions will be removed while keeping your meaning and details."}
          </div>

          {isListening && (
            <div className="interim-preview">
              Recording audio... Click Stop Dictation when finished.
            </div>
          )}
          {isTranscribing && (
            <div className="interim-preview">Transcribing with Gemini...</div>
          )}

          <div className="actions-row">
            <div className="btn-group">
              {isSupported && (
                <button
                  type="button"
                  className={`btn ${isListening ? "btn-recording" : ""}`}
                  onClick={isListening ? stop : start}
                  disabled={loading || isTranscribing}
                >
                  {isTranscribing ? (
                    <Loader2 size={16} className="spin" />
                  ) : isListening ? (
                    <MicOff size={16} />
                  ) : (
                    <Mic size={16} />
                  )}
                  {isTranscribing
                    ? "Transcribing..."
                    : isListening
                      ? "Stop Dictation"
                      : "Dictate"}
                </button>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={inputCleaned ? () => runEngineer(false) : cleanInput}
              disabled={loading || isTranscribing || isListening || !rawInput.trim()}
            >
              {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {loading
                ? loadingStage === "clean"
                  ? "Cleaning words..."
                  : loadingStage === "final"
                    ? "Creating final prompt..."
                    : "Creating first draft..."
                : inputCleaned
                  ? "Create First Draft"
                  : "Clean My Words"}
            </button>
          </div>

          {(error || speechError) && (
            <div className="error-banner">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error || speechError}</span>
            </div>
          )}
        </section>

        <section className="results-stack">
          {!result ? (
            <div className="card empty-state">
              <Sparkles size={32} color="#6366f1" />
              <h3>{inputCleaned ? "Your cleaned words are ready" : "Your first draft will appear here"}</h3>
              <p>
                {inputCleaned
                  ? "Review the cleaned text on the left, then create your first draft."
                  : "Paste or dictate your words, then clean them before creating a first draft."}
              </p>
            </div>
          ) : (
            <>
              <div className="card">
                <h2 className="card-title">Cleaned Words</h2>
                <p className="intent-text">{result.cleanedInput}</p>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">{resultStage === "draft" ? "First Draft" : "Final Prompt"}</h2>
                  <button type="button" className="btn" onClick={handleCopy}>
                    {copied ? <Check size={15} color="#10b981" /> : <Copy size={15} />}
                    {copied ? "Copied!" : "Copy Prompt"}
                  </button>
                </div>
                <pre className="compiled-pre">{result.fullCompiledPrompt}</pre>
              </div>

              {(resultStage === "draft" || result.clarifications.length > 0) && (
                <div className="card">
                  <div className="card-header">
                    <h2 className="card-title">
                      {resultStage === "draft" ? "Your input for the final prompt" : "More changes?"}
                    </h2>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={loading || !hasFinalInput}
                      onClick={() => runEngineer(true)}
                    >
                      {loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
                      {resultStage === "draft" ? "Create Final Prompt" : "Update Final Prompt"}
                    </button>
                  </div>
                  {result.clarifications.length > 0 && (
                    <>
                      <p className="input-hint">Answer any questions that matter to you.</p>
                      <div className="clarifications-list">
                        {result.clarifications.map((item) => (
                          <div key={item.id} className="clarification-item">
                            <label htmlFor={`clarify-${item.id}`}>{item.question}</label>
                            <input
                              id={`clarify-${item.id}`}
                              type="text"
                              placeholder={item.placeholder}
                              value={clarificationAnswers[item.id] ?? ""}
                              onChange={(e) =>
                                setClarificationAnswers((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  <label className="feedback-label" htmlFor="final-feedback">
                    What should I change or add?
                  </label>
                  <textarea
                    id="final-feedback"
                    className="input-box feedback-box"
                    placeholder="Add corrections, preferences, or any details missing from the first draft..."
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                  />
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
