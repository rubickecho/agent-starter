export type ChatRole = "user" | "assistant";

export type AgentStepKind =
  | "plan"
  | "tool-call"
  | "tool-result"
  | "final";

export type AgentStep = {
  id: string;
  kind: AgentStepKind;
  title: string;
  detail: string;
  turn: number;
  toolName?: string;
};

export type KnowledgeSnippet = {
  id: string;
  title: string;
  summary: string;
};

export type TodoDraft = {
  title: string;
  owner: string;
  dueDate: string;
  rationale: string;
  requiresConfirmation: true;
};

export type LearningCard = {
  topic: string;
  summary: string;
  keyPoints: string[];
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  draft?: TodoDraft | null;
  sources?: KnowledgeSnippet[];
  steps?: AgentStep[];
};

export type AgentReply = {
  message: ChatMessage;
  mode: "mock" | "openai";
};
