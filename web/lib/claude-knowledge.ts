// What the lesson writer knows about Claude before it reads anything the author gave it. The model was trained before today's
// screens existed, so this is the one place we write down how Claude's parts fit together and in what order people use them.
//
// Rules for editing this file:
// - Concepts and order of use are safe to state. Exact button labels change often, so don't add one unless you have seen it.
// - The author's screenshots and references always win over this text (the prompt says so).
// - Keep it short: every word is sent with every outline request.
export const CLAUDE_KNOWLEDGE = `Background on Claude (for ordering and explaining steps; never use it to invent a button or menu name):

What things are
- A skill is a folder with a SKILL.md file: plain instructions (and optional extra files) that Claude reads when the task matches. It teaches Claude how to do one kind of job.
- A plugin bundles skills, and can also bundle commands, agents, hooks and connectors, so a team can install them together. A plugin page lists its files; skills live in its "skills" folder, each in its own folder with a SKILL.md.
- A connector links Claude to another app or data source (for example a calendar or a drive) so Claude can read from it or act in it.
- A project in Claude holds files and instructions that apply to every chat inside it.
- In Claude Code (the terminal and desktop coding tool): CLAUDE.md holds standing instructions for a folder; slash commands run saved prompts; hooks run a script when something happens; MCP servers add tools.

How people actually work (the order matters)
- Find before use: you open the place where the thing lives (Plugins, Skills or Connectors in the sidebar or settings), then pick the specific item, then look inside it, and only then run or change it.
- If a step does install or add something, it comes after you have found it, not before. But a button called "Add" is not proof that a lesson installs anything: say only what the author or the references say that button does.
- Reading a skill comes before running it: open its SKILL.md, note what it asks for (inputs, modes, limits), then run it on your own material.
- Running a skill: start a chat or session, say what you want in plain words (or call the skill by name), give it the thing to work on, and read what comes back.
- Checking comes last: look at the result against what you wanted, then keep, change or run again.
- A setup step (sign in, turn something on, choose a mode) comes before the step that uses it.

Writing about it
- Use the names that are on the author's screens exactly. If a name is not on a screen or in a reference, describe the step instead of naming the interface.
- Say what Claude will do and what the person does. Keep the two apart ("You open the file. Claude reads it.").
- One step, one action, one place. Do not combine steps from different screens on one slide.`;
