import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import {
  CLEAN_INPUT_SCHEMA,
  CLEAN_INPUT_SYSTEM_INSTRUCTION,
  SYSTEM_INSTRUCTION,
  ENGINEERED_PROMPT_SCHEMA,
  GROQ_CLEAN_INPUT_SCHEMA,
  GROQ_JSON_SCHEMA,
} from "./schema.js";

const app = express();
app.use(express.json({ limit: "15mb" }));

const port = Number(process.env.PORT ?? 3001);
const groqModel = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
const geminiModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";

interface ClarificationAnswer {
  question: string;
  answer: string;
}

async function callGroq(userContent: string, apiKey: string) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: groqModel,
      messages: [
        { role: "system", content: SYSTEM_INSTRUCTION },
        { role: "user", content: userContent },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "engineered_prompt",
          strict: true,
          schema: GROQ_JSON_SCHEMA,
        },
      },
      max_completion_tokens: 4096,
      reasoning_effort: "low",
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Groq returned an empty response.");
  }

  return JSON.parse(content);
}

async function callGroqCleaner(rawInput: string, apiKey: string) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: groqModel,
      messages: [
        { role: "system", content: CLEAN_INPUT_SYSTEM_INSTRUCTION },
        { role: "user", content: rawInput },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "cleaned_input",
          strict: true,
          schema: GROQ_CLEAN_INPUT_SCHEMA,
        },
      },
      max_completion_tokens: 2048,
      reasoning_effort: "low",
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Groq returned an empty cleaned input.");
  }

  const parsed = JSON.parse(content);
  if (typeof parsed.cleanedInput !== "string" || !parsed.cleanedInput.trim()) {
    throw new Error("Groq did not return cleaned input.");
  }
  return parsed.cleanedInput.trim();
}

async function callGemini(userContent: string, apiKey: string) {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: geminiModel,
    contents: userContent,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: ENGINEERED_PROMPT_SCHEMA,
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return JSON.parse(text);
}

app.post("/api/clean", async (req, res) => {
  const rawInput = typeof req.body?.rawInput === "string" ? req.body.rawInput.trim() : "";
  if (!rawInput) {
    res.status(400).json({ error: "Please provide text to clean." });
    return;
  }

  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  let groqError: unknown = null;

  if (groqKey) {
    try {
      const cleanedInput = await callGroqCleaner(rawInput, groqKey);
      res.json({ cleanedInput });
      return;
    } catch (err) {
      groqError = err;
      console.warn("Groq input cleanup failed, falling back to Gemini:", err);
    }
  }

  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: rawInput,
        config: {
          systemInstruction: CLEAN_INPUT_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: CLEAN_INPUT_SCHEMA,
        },
      });
      const parsed = JSON.parse(response.text ?? "");
      if (typeof parsed.cleanedInput !== "string" || !parsed.cleanedInput.trim()) {
        throw new Error("Gemini did not return cleaned input.");
      }
      res.json({ cleanedInput: parsed.cleanedInput.trim() });
      return;
    } catch (geminiErr) {
      const primaryMsg = groqError instanceof Error ? groqError.message : null;
      const fallbackMsg =
        geminiErr instanceof Error ? geminiErr.message : "Gemini cleanup failed.";
      console.error("Groq and Gemini input cleanup failed:", { groqError, geminiErr });
      res.status(502).json({
        error: primaryMsg
          ? `Groq cleanup failed (${primaryMsg}); Gemini fallback also failed (${fallbackMsg})`
          : fallbackMsg,
      });
      return;
    }
  }

  res.status(500).json({
    error: "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured.",
  });
});

app.get("/api/health", (_req, res) => {
  const hasGroqKey = Boolean(process.env.GROQ_API_KEY);
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY);
  res.json({
    ok: true,
    hasApiKey: hasGroqKey || hasGeminiKey,
    hasGroqKey,
    hasGeminiKey,
    model: hasGroqKey ? groqModel : geminiModel,
    fallbackModel: hasGeminiKey ? geminiModel : null,
  });
});

app.post("/api/transcribe", async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({
      error: "GEMINI_API_KEY is not configured. Add it to your .env file and restart the server.",
    });
    return;
  }

  const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64 : "";
  const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm";
  if (!audioBase64) {
    res.status(400).json({ error: "No audio data received." });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: geminiModel,
      contents: [
        { inlineData: { data: audioBase64, mimeType } },
        {
          text: "Transcribe this voice recording verbatim into plain text. Return only the spoken words with no extra commentary or formatting.",
        },
      ],
    });

    const transcript = response.text?.trim() ?? "";
    res.json({ transcript });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to transcribe audio.";
    console.error("Error transcribing audio:", err);
    res.status(500).json({ error: message });
  }
});

app.post("/api/engineer", async (req, res) => {
  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!groqKey && !geminiKey) {
    res.status(500).json({
      error:
        "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured. Add at least one to .env and restart the server.",
    });
    return;
  }

  const rawInput = typeof req.body?.rawInput === "string" ? req.body.rawInput.trim() : "";
  if (!rawInput) {
    res.status(400).json({ error: "Please provide rawInput text to engineer." });
    return;
  }

  const clarifications: ClarificationAnswer[] = Array.isArray(req.body?.clarifications)
    ? req.body.clarifications.filter(
        (c: unknown): c is ClarificationAnswer =>
          Boolean(c) &&
          typeof (c as ClarificationAnswer).question === "string" &&
          typeof (c as ClarificationAnswer).answer === "string" &&
          (c as ClarificationAnswer).answer.trim().length > 0
      )
    : [];

  let userContent = `RAW USER INPUT:\n"""\n${rawInput}\n"""`;
  if (clarifications.length > 0) {
    const formattedAnswers = clarifications
      .map((c, idx) => `${idx + 1}. Q: ${c.question}\n   A: ${c.answer.trim()}`)
      .join("\n");
    userContent += `\n\nUSER CLARIFICATIONS:\n${formattedAnswers}\n\nIncorporate these answers faithfully into the revised final prompt. Do not add any requirements the user did not provide.`;
  }

  let groqError: unknown = null;

  if (groqKey) {
    try {
      const parsed = await callGroq(userContent, groqKey);
      res.json(parsed);
      return;
    } catch (err) {
      groqError = err;
      console.warn("Groq failed, falling back to Gemini:", err);
    }
  }

  if (geminiKey) {
    try {
      const parsed = await callGemini(userContent, geminiKey);
      res.json(parsed);
      return;
    } catch (geminiErr) {
      const primaryMsg =
        groqError instanceof Error ? groqError.message : null;
      const fallbackMsg =
        geminiErr instanceof Error ? geminiErr.message : "Gemini fallback failed.";
      console.error("Both Groq and Gemini failed:", { groqError, geminiErr });
      res.status(502).json({
        error: primaryMsg
          ? `Groq failed (${primaryMsg}); Gemini fallback also failed (${fallbackMsg})`
          : fallbackMsg,
      });
      return;
    }
  }

  res.status(502).json({
    error:
      groqError instanceof Error
        ? groqError.message
        : "Groq failed and no GEMINI_API_KEY fallback is configured.",
  });
});

// Serve built frontend in production
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, "../dist");
app.use(express.static(distDir));
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) {
    next();
    return;
  }
  res.sendFile(path.join(distDir, "index.html"), (err) => {
    if (err) next();
  });
});

app.listen(port, () => {
  console.log(
    `Prompt Guru API listening on http://localhost:${port} (primary: ${groqModel}, fallback: ${geminiModel})`
  );
});
