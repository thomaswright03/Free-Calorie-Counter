// What the latest round of changes did, shown in Settings → Latest Update.
// Each round REPLACES this file's contents: the date, a summary of this
// round only, and this round's visible changes (6 at most). Earlier rounds
// are in the git history, not here. A unit test fails if the date is older
// than the newest commit that touched docs/, or the list grows past 6.

export const LATEST_UPDATE = {
  date: '2027-01-01',
  summary:
    'The privacy policy and terms now cover photo estimates, an optional extra that is off unless someone sets it up with their own Anthropic API key. If you don’t, nothing changes: everything stays on your device.',
  /** What you can see in the app, listed first. */
  frontend: [
    'Privacy policy: a new section says what a photo estimate sends, to whom, and how to turn it off.',
    'Where photo estimates are set up: each food is listed beside its calories, with a short explanation of the number, and a sauce is counted once however it’s served.',
    'Terms of service: photo estimates are guesses made by AI, not for medical decisions.',
  ],
};
