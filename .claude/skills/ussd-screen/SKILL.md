---
name: ussd-screen
description: Use when adding or changing a WERK USSD menu, screen or flow.
---

# USSD screen / flow

1. Find where the screen sits in the menu tree in `docs/architecture.md` §7. Update the tree there first if it changes.
2. Count screens: the whole flow from dialing to `END` must be **≤ 5 screens**. If it's longer, send the rest by SMS.
3. Write the renderer in `channels/ussd/screens/<name>.ts` as a pure function `(state) => string`.
4. Draft the text and check it:
   - ≤ 160 characters, including `CON `
   - Numbered options, `0.Back`, and `9.More` for lists
   - No emojis, and only abbreviations a first-time user would understand ("GHS80/shift" is OK)
5. Wire it in the router (`channels/ussd/router.ts`). Map input → call a **module use case** → render. No business logic in the router.
6. Tests in `channels/ussd/__tests__/`:
   - The length test for every new screen
   - A flow test posting the `text` sequence (e.g. `"1*2*4821*1"`) and asserting the final `END` message plus the DB effect
7. Try it in the aggregator simulator if one is configured, and note the result in the commit message.
