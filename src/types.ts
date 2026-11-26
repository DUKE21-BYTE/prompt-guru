export interface ClarificationItem {
  id: string;
  question: string;
  placeholder: string;
}

export interface EngineeredPromptResult {
  cleanedInput: string;
  fullCompiledPrompt: string;
  clarifications: ClarificationItem[];
}
