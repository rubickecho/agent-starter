export type ChatRole = "user" | "assistant";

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

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  draft?: TodoDraft | null;
  sources?: KnowledgeSnippet[];
};

export type AgentReply = {
  message: ChatMessage;
  mode: "mock" | "openai";
};
