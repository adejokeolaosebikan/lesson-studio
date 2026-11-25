# AI provider test: gemini / gemini-3.5-flash-lite

```
Provider: gemini / gemini-3.5-flash-lite
Topics tested:            2
Verdict:                  PASS

Ideas came back right:    100%
Outline came back:        100%
Right on the first try:   100%
Right after repair:       100%   (this is what you would see)
Needed a repair:          0%
Voiceover length error:   10% off target on average
Stand-in text slides:     0
Slide designs per lesson: 5.5 on average
AI calls per topic:       3.5
Seconds per topic:        31.1
```

## Topic by topic

| # | Topic | Secs | Calls | First try | After repair | Words off | Designs |
|---|---|---|---|---|---|---|---|
| 1 | How new team leads can give feedback that actually | 19.7 | 3 | clean | clean | 10% | 5 |
| 2 | Git branches explained for people who have never u | 42.5 | 4 | clean | clean | 10% | 6 |

## Read these yourself

The score cannot judge whether the writing is good or accurate. Here are the first three lessons in full.

### 1. How new team leads can give feedback that actually lands (90s) — idea: "The SBI Feedback Formula"
1. **Mastering the SBI Feedback Formula** [cover]
   - • Stop defensiveness and deliver feedback that actually lands.
   > Ever give feedback that made someone instantly defensive? Let us fix that right now. When you manage engineers and product teams, how you frame your critique matters deeply. Let us explore a foolproof method to keep your team motivated and growing.
2. **The Three SBI Components** [steps]
   - subtitle: Structure your message for clarity and zero emotion.
   - step 1: 1. Situation — Pinpoint the exact time and place. — [Anchor the conversation in a specific context.] — [Avoid vague generalizations about past performance.]
   - step 2: 2. Behavior — Describe observable actions only. — [Focus strictly on what was said or done.] — [Leave out any assumptions regarding their internal motives.]
   - step 3: 3. Impact — Share the direct results of the action. — [Explain how the behavior affected the team or project.] — [Connect the dots so the consequences are undeniably clear.]
   > Break your message down into three distinct parts. First, name the specific situation clearly. Second, describe the observable behavior without any judgment. Third, explain the tangible impact it had on the wider team or the final product delivery today.
3. **Seeing SBI in Action** [cards]
   - subtitle: Compare messy feedback with a clean SBI delivery.
   - card 1: The Old Way — You always interrupt people in meetings and it ruins the team vibe.
   - card 2: The SBI Way — During today's sprint planning, you spoke over Sarah before she finished, which prevented us from hearing her full technical assessment.
   > Notice the difference here. Vague complaints make people defensive because they feel personally attacked. By stripping away emotional language and focusing strictly on observable facts, you invite a constructive dialogue instead of a heated argument every single time.
4. **Reviewing Your Feedback Draft** [checklists]
   - subtitle: Run through this quick checklist before speaking up.
   - card 1: Fact Check — Check your statements for objective accuracy. — [Removed all loaded adjectives] — [Specified exact time and place] — [Focused on actions not character] — [Verified the impact is true]
   - card 2: Delivery Prep — Prepare your mindset for a calm conversation. — [Planned a private setting] — [Adopted a supportive tone] — [Ready to listen to their side] — [Committed to a forward focus]
   - tip: Tip: Always deliver this framework in a private one-on-one setting.
   > Before you schedule that sync with your team member, run your talking points through this quick mental filter. Ensure you removed any loaded adjectives, verified your timeline, and prepared yourself to genuinely listen to their important perspective now.
5. **Quick Recap** [numbered-list]
   - card 1: Use Situation — Always anchor your conversation in a specific time and place.
   - card 2: Describe Behavior — Stick purely to objective actions you could actually observe.
   - card 3: State Impact — Clarify the real consequences for the team or project outcome.
   > To wrap up, remember the formula: Situation, Behavior, Impact. For your main action today, write out one piece of pending feedback using these three steps before your next scheduled one-on-one meeting with your direct report.

### 2. Git branches explained for people who have never used version control (120s) — idea: "Save Games for Code: What is a Branch?"
1. **Save Games for Code** [cover]
   - • What is a Git branch?
   > Imagine playing a tough video game where you really want to try a risky boss battle without losing your progress. You create a special save file first, just in case everything goes completely wrong during the fight.
2. **Your Main Code Path** [steps]
   - subtitle: How normal project timelines work in software development.
   - step 1: The Main Timeline — Your primary code path is like the main story mode in your favorite game. — [Every working feature gets added here eventually.] — [Keeping it stable is critical for your project's health.]
   - step 2: The Risky Experiment — Adding experimental features directly here is dangerous and can break everything. — [A single bug can crash the entire application.] — [You need a safety net before making big changes.]
   > In programming, your main timeline is like the main story mode of a game. Working features live here. But making risky changes directly on this main path is dangerous because one tiny mistake breaks the entire application.
3. **Branching Out Safely** [cards]
   - subtitle: Create an alternate universe for your code experiments.
   - card 1: Clone State — A branch is an exact duplicate of your project at a specific moment.
   - card 2: Isolated Play — Whatever you build or break inside this branch stays completely contained there.
   - card 3: Main Unharmed — Your original game save remains pristine while you test your wild new ideas.
   > This is where a Git branch comes in handy. It is simply an alternate timeline or a duplicate save state. You can experiment freely, knowing your original project remains completely safe from any accidental bugs you introduce.
4. **Branch vs Main** [columns]
   - subtitle: Comparing safe experimentation with your primary production timeline.
   - card 1: Main Branch — The core timeline. — [Stable code only] — [Publicly visible] — [Tested thoroughly]
   - card 2: Feature Branch — The sandbox zone. — [Wild experiments] — [Private sandbox] — [Disposable saves]
   > Think of the main branch as your finished game cartridge. A feature branch is your temporary sandbox. You test wild ideas there without affecting anyone else who relies on the stable version of the software every single day.
5. **Branch Workflow** [numbered-list]
   - card 1: Create Branch — Make your copy before you write any experimental code.
   - card 2: Build Feature — Write and test your new ideas inside the safe zone.
   - card 3: Merge Back — Combine your successful work into the main timeline.
   > The workflow is simple. First, you create your branch. Next, you build and test your new feature safely. Finally, when everything works perfectly, you merge your successful changes back into the main project timeline for everyone.
6. **Why Use Branches** [checklists]
   - subtitle: The core benefits of adopting version control habits early.
   - card 1: Safety Benefits — Protecting your baseline work. — [Zero fear of breaking things] — [Easy undo functionality] — [Clean project history] — [Sandbox experimentation]
   - card 2: Team Benefits — Collaborating without conflicts. — [Parallel development tracks] — [Independent feature work] — [Review code safely] — [Organized releases]
   - tip: Tip: Always name your branches after the specific feature you are building.
   > Branches give you absolute freedom. You code without fear because mistakes stay trapped inside your temporary save file. Plus, teams can build different features simultaneously without stepping on each other's toes or overwriting important work.
7. **Recap and Action** [steps]
   - subtitle: Wrap up your learning and take your first step.
   - step 1: Core Concept — A branch is just a safe save-state for your code. — [It isolates experimental changes from your main project.] — [It lets you build and test with complete peace of mind.]
   - step 2: Your Next Step — Open your terminal and create your very first Git branch. — [Run git branch test-save today to try it out.] — [Practice making a small change inside your new branch.]
   > To recap, a branch is just a safe save-state for your code, letting you experiment without worry. Your action for today is simple: open your terminal and create your very first Git branch to test this out.
