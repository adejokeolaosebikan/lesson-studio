import type { Plan } from "./ai/prompts";

/** Plain text keeps author-supplied content inert, including links and markup copied into notes. */
export function guide(plan: Plan) {
  const steps = plan.sections.map((s, i) => {
    const tasks = s.points.length ? s.points : (s.cards ?? []).flatMap(c => [c.title, c.body, ...(c.items ?? [])]);
    return [`${i + 1}. ${s.heading}`, s.subtitle, ...tasks.filter(Boolean).map(t => "• " + t), s.narration, s.note]
      .filter(Boolean).join("\n");
  });
  return [plan.title, plan.objective, ...steps].filter(Boolean).join("\n\n") + "\n";
}
