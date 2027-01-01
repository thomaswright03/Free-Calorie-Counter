// What the latest round of changes did, shown in Settings → Latest Update.
// Each round REPLACES this file's contents: the date, a summary of this
// round only, and this round's visible changes (6 at most). Earlier rounds
// are in the git history, not here. A unit test fails if the date is older
// than the newest commit that touched docs/, or the list grows past 6.

export const LATEST_UPDATE = {
  date: '2027-01-01',
  summary:
    'Setting up photo estimates, an optional extra that is off unless someone adds their own Anthropic API key, is easier to reach. Nothing else changes.',
  /** What you can see in the app, listed first. */
  frontend: [
    'Settings: the box for setting up photo estimates can be opened from the Settings button as well as from the title.',
  ],
};
