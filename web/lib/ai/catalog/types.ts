export type Choice = { provider: string; model: string };
export type Protocol = "chat" | "responses" | "messages" | "generate";
export type WritingModel = {
  id: string;
  name: string;
  context: number | null;
  input: number | null;
  output: number | null;
  protocol: Protocol;
  priceSource: string | null;
  variableRate: boolean;
  planCreditsPer10k?: { input: number; output: number };
};
