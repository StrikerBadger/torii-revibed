import { buildTutorialFromSpec } from '../engine/store';
import type { TutorialDocument } from '../engine/types';

const PROFILES_PY = `def profile_info(username, followers=1):
    print("Username: " + username)
    print("Followers: " + str(followers))

profile_info("Sammy")
profile_info("Sammy", 945)

def greet_member(username, role="Member"):
    print(f"Welcome, {username} ({role})!")

greet_member("Sammy")
greet_member("Sammy", role="Maintainer")`;

export function createMaintenanceLabTutorial(): TutorialDocument {
  return buildTutorialFromSpec(
    {
      id: 'maintenance-study',
      title: 'Functions & Default Arguments (CHI Study Task)',
      subtitle: 'Based on the CHI 2020 in-lab evaluation maintenance tasks (Subtasks A, B, C)',
      description:
        'Try the exact 3 maintenance subtasks from Head et al.’s user study: a linked edit, a localized edit via fork, and a revert edit (where 70% of study participants hit a surprising usability wall!).',
      badge: 'CHI Study Task',
      badgeTone: 'study',
      languageLabel: 'Python 3',
      paperReference: 'Head et al., CHI 2020 — Section "In-Lab Usability Study: Maintenance Tasks"',
      defaultOutputKind: 'console',
      entryPath: 'profiles.py',
    },
    [{ path: 'profiles.py', language: 'python', content: PROFILES_PY }],
    [
      {
        type: 'text',
        variant: 'exercise',
        markdown: `### Seminar In-Class Exercise (CHI 2020 Maintenance Benchmark)
Try completing the **three subtasks** that study participants performed in Head et al. (CHI 2020):

1. **Subtask A — Linked Edit:** Change \`"Sammy"\` to \`"Alex"\` in the first call snippet below. Notice how the Reference Implementation and **both** outputs update in seconds!
2. **Subtask B — Localized Edit:** In Section 2 below, \`profile_info\` is repeated. Turn **Sync edits OFF** on that snippet and change \`followers=1\` to \`followers=100\`. Verify that Output 1 stays \`Followers: 1\` while Output 2 changes to \`Followers: 100\`!
3. **Subtask C — Revert Edit (The 30% Pass-Rate Challenge!):** Now try to **revert** \`profile_info\` back to \`followers=1\` in Section 3 by selecting lines \`1–3\` in \`profiles.py\` and clicking **Add Snippet**. Watch closely — does it actually revert? *(6 of 7 participants who failed Subtask C fell into this exact mental-model trap!)*`,
      },
      {
        type: 'text',
        markdown: `## 1. Defining Default Argument Values
In Python, you can assign default values to parameters in a function definition. Here \`followers\` defaults to \`1\` when the caller omits it.`,
      },
      {
        type: 'snippet',
        path: 'profiles.py',
        startLine: 1,
        endLine: 3,
        title: 'Initial profile_info() definition',
      },
      {
        type: 'text',
        markdown: `Calling \`profile_info\` with only a username uses the default value \`1\`:`,
      },
      {
        type: 'snippet',
        path: 'profiles.py',
        startLine: 5,
        endLine: 5,
        title: 'Call with default argument',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 1 — Original Default',
      },
      {
        type: 'text',
        markdown: `## 2. Overriding Defaults & Experimenting Locally
Now let's revisit \`profile_info\` to experiment with a higher default follower count for this step only (**Subtask B**: toggle **Sync edits OFF** on this snippet and edit \`followers=1\` → \`followers=100\`):`,
      },
      {
        type: 'snippet',
        path: 'profiles.py',
        startLine: 1,
        endLine: 3,
        title: 'Repeated profile_info() — fork me for Subtask B!',
      },
      {
        type: 'snippet',
        path: 'profiles.py',
        startLine: 6,
        endLine: 6,
        title: 'Call with explicit follower count',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 2 — After Localized Edit',
      },
      {
        type: 'text',
        markdown: `## 3. Keyword Arguments (and Subtask C Revert Area)
Finally, let's introduce keyword arguments with \`greet_member\`. *(For **Subtask C**, select lines 1–3 in \`profiles.py\` and click **Add Snippet** here to see what happens when you try to revert a forked function!)*`,
      },
      {
        type: 'snippet',
        path: 'profiles.py',
        startLine: 8,
        endLine: 12,
        title: 'greet_member() with keyword argument',
      },
      {
        type: 'output',
        kind: 'console',
        label: 'Output 3 — Final Program Output',
      },
    ]
  );
}
