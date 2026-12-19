// Claude Code PreToolUse hook for Bash: refuses `git commit` / `git push` while the current branch is main (or master),
// and refuses any push that names main as the target. GitHub's own branch protection needs a paid plan for private repositories,
// so this is the guard that keeps work on feature branches. Exit code 2 blocks the command and shows the message to Claude.
//
// If this hook ever misbehaves it fails OPEN (the command is allowed), so it can never lock the owner out of the shell.
const { execFileSync } = require("node:child_process");

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  try {
    const raw = String(JSON.parse(input)?.tool_input?.command ?? "");
    // Words inside a commit message or a heredoc body are text, not commands: "... blocks git push on main" must not trigger this.
    const command = raw
      .replace(/<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2\b/g, "<<HEREDOC")
      .replace(/(-m|--message)(=|\s+)("(?:[^"\\]|\\.)*"|'[^']*')/g, '$1 ""');
    const commits = /\bgit\b[^|;&\n]*\bcommit\b/.test(command);
    const pushes = /\bgit\b[^|;&\n]*\bpush\b/.test(command);
    if (!commits && !pushes) return;

    let branch = "";
    try {
      branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return; // not a git repository here: nothing to protect
    }

    const onMain = branch === "main" || branch === "master";
    // A push that names main as its destination: `git push origin main`, `git push origin HEAD:main`, `... :refs/heads/main`.
    const targetsMain = pushes && /(^|[\s:/])(main|master)(\s|$)/.test(command.replace(/^.*\bpush\b/, ""));

    // Deleting a branch on the remote (`git push origin --delete feature/x`) cannot change main, and the post-merge clean-up needs it
    // while main is checked out. Deleting main itself is still caught by targetsMain.
    const deletes = pushes && /\s(--delete|-d)(\s|$)/.test(command.replace(/^.*\bpush\b/, ""));

    if ((commits && onMain) || (pushes && ((onMain && !deletes) || targetsMain))) {
      process.stderr.write(
        "Blocked: do not commit or push to main. Create a feature branch (git checkout -b feature/<name>), commit there, push the branch " +
          "and open a pull request into main. See CLAUDE.md, 'Branches and pull requests'.\n",
      );
      process.exit(2);
    }
  } catch {
    // Anything unexpected (bad input, parse error): allow the command.
  }
});
