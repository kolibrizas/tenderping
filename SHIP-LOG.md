# SHIP-LOG

## v1 — 13 Dec 2026

Text START, say what you do and where you work, and TenderPing texts back open public contracts. Sample tenders are included so it runs with no keys. Nebius Token Factory writes the reply when a key is set; otherwise the badge says offline fallback.

## v1.1 — 13 Dec 2026

First real user test (Andrius, iPhone) found an onboarding loop: after "It projects Lithuania" the bot kept asking for the region and a bare "Lithuania" overwrote the trade. Fixed.

- A reply to the region question now only fills the region. It never replaces the trade.
- "It projects Lithuania" now reads as trade "IT projects" and place "Lithuania", so TenderPing skips the question and sends matches. Nebius extracts a trade and a place from one sentence, and the offline parser does the same with a known country list (names, and capital codes like LT).
- Country names and codes for TED countries now match the tender's country, so Lithuania, UK, US, Australia and EU searches return the right tenders. CVPIS tenders carry their own source label.
- Nebius gets 6 seconds per call (was 2), well inside Linq's 15 second reply budget.
- Tests added for the loop, slot filling, unknown places, country matching and the Nebius path.

## v1.2 — 13 Dec 2026

Second real user test found three problems: the matches were never listed, a stale "IT projects" label showed up, and questions got a canned status reply. Fixed.

- The model no longer writes replies for commands. It had invented "3 open matches" when there were none, and "IT projects" from an example in its own prompt. Replies are now built from the data. The model reads free text and sorts out the profile.
- Matches are listed as real items: "1/3 Title", buyer, deadline, and the tender's own source link, in 1 to 3 texts. An honest "No open ... contracts" when there are none.
- MORE pages three at a time and starts again from the top when nothing is unseen. A message only counts as MORE if it is short, so "more tenders in Poland?" is a question.
- Free-text questions go to Nebius with the profile and match counts as context. It picks "show current", "show more" or "answer" and writes one short sentence. The code lists the tenders, so links are never invented. Without Nebius a keyword fallback does the same.
- Plural keywords match singular titles ("websites" finds "website"). Websites and web design count as IT work.
