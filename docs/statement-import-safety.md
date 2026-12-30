# Statement import checks for iPhone and Android

The relay parses files in `server/src/imports.ts`. Both clients validate the returned rows and use the same import planner and duplicate checks. Deploying a relay alone cannot fix how an installed app merges two files in one delivery.

## Bank or credit card

Use evidence from the statement heading and the source columns. An account number underneath a credit card statement title can identify that card. A payment destination, linked debit card, or number in an individual transaction cannot identify the whole statement. A missing identifier must stay unresolved. Split a file with conflicting account sections into one statement per account before retrying.

The parser recognizes additional credit and deposit headings in selected European and East Asian languages. It also handles selected Japanese, Chinese and Korean debit and credit tables, year-first dates, and full-width, Devanagari, Bengali and Thai decimal digits. The tests cover specific layouts. They do not establish support for all banks, currencies, calendars, scanned PDFs or languages. Leave ambiguous dates, signs, pending transactions and unsupported column layouts out of the ledger. A currency mismatch must never silently convert an amount.

## Repeated activity

One upload and row number identify a file occurrence. Different row numbers in a single file can represent genuine repeated purchases. Compare across files using the resolved instrument, date, amount, direction and merchant. A bank's debit-card alert can describe an account purchase. A credit card with the same digits is a separate instrument. A date range alone cannot identify a duplicate.

When a row matches a transaction being added in the same batch, save the additional file occurrence with that transaction. The same one-to-one rule applies to a transaction already saved. Claims can carry the file's masked instrument, stated balance and transfer evidence so an alert missing those details cannot combine contradictory statements on a later import. Older claims remain readable. Prior clients with a strict field allowlist may reject a new backup containing these extra fields.

## Validation

Run `npm --prefix server test`, then `bash scripts/test/build.sh` and `node --test --test-concurrency=1 scripts/test/repair/statement-*.test.cjs`. Run `node scripts/test/import-plan.test.js` and `npm run typecheck` as well. The generated PDF and CSV test passes parsed rows through the relay validator, planner, ledger and a reload in both file orders.

Before shipping, check both platforms with a test ledger. Import the same activity as a PDF and reordered CSV together and separately. Reopen the app, import again, then try a partial overlap with a second equal purchase. Confirm one copy of each genuine purchase. Verify a matching bank debit, card repayment and SMS do not inflate income or spending. Check ambiguous suffixes, contradictory balances, foreign currencies and a password-protected statement. Keep real customer statements and message content out of fixtures and logs.
