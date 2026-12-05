# Daily search on the owner's computer (free)

The GitHub workflow switches off expired rows every day for free. Finding new
scholarships and internships needs web search; instead of a paid API key, a
scheduled Claude task in the Claude desktop app does the search on the owner's
existing subscription and hands its candidates to this script, which applies the
same checks as the API path (deadline at least 3 days ahead, not already listed,
official URL opens) before inserting.

- Keys: `scripts/refresh/.env` (git-ignored): `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
- See what is listed: `LIST=1 node --env-file=.env refresh-opportunities.mjs`
- Add candidates: `IMPORT=candidates.json node --env-file=.env refresh-opportunities.mjs`
  (`DRY_RUN=1` to check without writing). The JSON is
  `{"scholarships":[…],"internships":[…]}` with the fields of `ScholarshipOut` /
  `InternshipOut` in refresh-opportunities.mjs.
- The task is `masarak-daily-opportunities` in the app's scheduled tasks; it runs
  while the app is open and the computer is on, or at the next launch.
