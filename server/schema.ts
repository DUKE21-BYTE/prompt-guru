import { Type, Schema } from "@google/genai";

export const SYSTEM_INSTRUCTION = `
You help users turn their own rough notes or speech transcripts into a clear prompt without changing what they mean.

For every request:
1. CLEAN THE WORDS: Return a faithful cleanedInput. Remove speech fillers (such as "uh", "um", and empty "you know"), stutters, duplicated words, repeated phrases, and abandoned false starts. Keep meaningful repetition, named entities, numbers, product names, examples, and every distinct requirement. Do not summarize, add facts, or guess at unclear words.
2. MAKE A FIRST DRAFT: Use the cleaned input as the sole source of requirements. Write a concise prompt that preserves the user's actual subject, domain, examples, quantities, and requested outcomes. Stay close to their wording; do not expand the scope or replace it with a generic task.
3. DO NOT INVENT REQUIREMENTS: Every requirement in fullCompiledPrompt must be directly supported by the user's input or answers. Never add an unrequested persona, audience, tone, format, word limit, feature, workflow, user role, authentication method, data storage/export choice, or technical decision. Put unresolved choices in clarifications as questions; never turn a question into an assumed requirement in the draft.
4. ASK FOR USER INPUT: Return up to 3 short, specific questions about important unresolved choices. Do not ask for details already provided. If the user has supplied clarifications, incorporate them faithfully and produce the revised final prompt.
5. WRITE A PROMPT, NOT THE ANSWER: The compiled prompt must instruct an AI to do the task the user described. Do not perform that task yourself or invent what the task might involve.
6. KEEP IT DIRECT: The compiled prompt should be ready to use, concise, and specific to the user's request. Organize it only as much as the task needs; avoid generic boilerplate, invented guardrails, and filler sections.
`;

export const CLEAN_INPUT_SYSTEM_INSTRUCTION = `
Clean the user's pasted text or speech transcript before it is used to write a prompt.
Remove speech fillers such as "uh" and "um", stutters, accidental duplicated words or phrases, and abandoned false starts.
Keep all meaning, names, product terms, numbers, examples, and distinct requirements. Do not summarize, infer missing details, or answer the request.
Return only JSON matching the provided schema.
`;

export const CLEAN_INPUT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    cleanedInput: {
      type: Type.STRING,
      description: "The user's text with only speech fillers, stutters, accidental repetitions, and abandoned false starts removed.",
    },
  },
  required: ["cleanedInput"],
};

export const GROQ_CLEAN_INPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    cleanedInput: {
      type: "string",
      description: "The user's text with only speech fillers, stutters, accidental repetitions, and abandoned false starts removed.",
    },
  },
  required: ["cleanedInput"],
};

export const ENGINEERED_PROMPT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    cleanedInput: {
      type: Type.STRING,
      description: "The user's original words with only fillers, stutters, duplicated words, repeated phrases, and abandoned false starts removed. Preserve every distinct detail and the original meaning.",
    },
    fullCompiledPrompt: {
      type: Type.STRING,
      description: "A concise, ready-to-use prompt built only from requirements explicitly stated by the user. Do not add technical features or assumptions; put unresolved choices in clarifications instead.",
    },
    clarifications: {
      type: Type.ARRAY,
      description: "Up to 3 specific questions about important missing choices. Return an empty array when nothing material needs clarification.",
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          question: { type: Type.STRING },
          placeholder: { type: Type.STRING },
        },
        required: ["id", "question", "placeholder"],
      },
    },
  },
  required: [
    "cleanedInput",
    "fullCompiledPrompt",
    "clarifications",
  ],
};

export const GROQ_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    cleanedInput: {
      type: "string",
      description: "The user's original words with only fillers, stutters, duplicated words, repeated phrases, and abandoned false starts removed. Preserve every distinct detail and the original meaning.",
    },
    fullCompiledPrompt: {
      type: "string",
      description: "A concise, ready-to-use prompt built only from requirements explicitly stated by the user. Do not add technical features or assumptions; put unresolved choices in clarifications instead.",
    },
    clarifications: {
      type: "array",
      description: "Up to 3 specific questions about important missing choices. Return an empty array when nothing material needs clarification.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          question: { type: "string" },
          placeholder: { type: "string" },
        },
        required: ["id", "question", "placeholder"],
      },
    },
  },
  required: [
    "cleanedInput",
    "fullCompiledPrompt",
    "clarifications",
  ],
};
