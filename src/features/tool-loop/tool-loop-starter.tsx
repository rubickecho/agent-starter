import { AgentStarterShell } from "@/components/agent-starter";

export function ToolLoopStarter() {
  return (
    <AgentStarterShell
      approveEndpoint="/api/learn/tool-loop/approve"
      chatEndpoint="/api/learn/tool-loop/chat"
    />
  );
}
