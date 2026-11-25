/** An AI problem the user can understand and sometimes fix (a missing key, no credit, a refusal). Safe to show as-is. */
export class AIUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIUserError";
  }
}

/** The message to show for any error thrown while calling the AI: ours as written, anything else generic. */
export const aiErrorMessage = (e: unknown, fallback: string) => (e instanceof AIUserError ? e.message : fallback);
