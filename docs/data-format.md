# Portfolio JSON format

Your portfolio lives in a JSON file that **you** own — on your disk, in your
Google Drive, wherever you like. This repository only contains a fictional
sample (`data/sample-portfolio.json`). Never commit your real file to a
public repository.

## Shape

```json
{
  "baseCurrency": "EUR",
  "cash": 2500.0,
  "positions": [
    {
      "symbol": "EXAMPLE-WORLD-ETF",
      "name": "Example World Equity ETF (fictional)",
      "venue": "XETRA",
      "currency": "EUR",
      "quantity": 40,
      "costBasis": 3600.0,
      "quoteSymbol": "example.de",
      "fxToBase": 1,
      "previousClose": 95.1
    }
  ]
}
```

| Field | Required | Meaning |
|---|---|---|
| `baseCurrency` | yes | Currency totals are shown in, e.g. `EUR`. |
| `cash` | no | Cash balance in `baseCurrency`. It is whatever you declare; the app cannot verify it against your broker. |
| `positions[].symbol` | yes | Your own identifier for the position. |
| `positions[].name` | yes | Display name. |
| `positions[].venue` | yes | Key into `data/exchange-calendars.json`: `XETRA`, `TRADEGATE`, `LS`, `NYSE`, `NASDAQ`, `TSE` (add your own venues there). |
| `positions[].currency` | yes | Currency the price is quoted in. |
| `positions[].quantity` | yes | Units held. |
| `positions[].costBasis` | yes | Total amount paid, in the position's currency. |
| `positions[].quoteSymbol` | no | Symbol understood by your quote provider (Stooq by default). Without it the position is shown without a live price. |
| `positions[].fxToBase` | no | Multiplier from the position currency to `baseCurrency`. Update it when you import, or wire your own FX source. |
| `positions[].previousClose` | no | Previous session close, used for the last-session gain when the provider does not supply it. |

This format is intentionally close to a simple hand-maintained
`portfolio-datos.json`-style file: if you already keep positions, cash and
cost in JSON, renaming fields to the table above is the whole migration.

## Using it with Google Drive (no credentials in code)

Option A — file picker (simplest, works offline): keep `portfolio.json` in
your Drive, download or sync it to the device, and use **Import portfolio
JSON**. The app stores a copy in the browser's local storage; re-import
whenever you edit the Drive file. **Export current JSON** writes the
current state back out so you can re-upload it.

Option B — URL import: share the Drive file as “anyone with the link” and
use the direct-download form
`https://drive.google.com/uc?export=download&id=FILE_ID` in **Load URL**.
Understand the trade-off before doing this: anyone who obtains that link
can read your positions, and Drive may block the fetch with CORS or a
virus-scan interstitial for larger files. For real portfolios, Option A is
the recommended route. This app contains no Drive credentials and performs
no OAuth; if you want authenticated sync, fork it and add your own flow
with your own client ID, kept out of the repository.

## Importing from the demo page

Four ways, all local-only (nothing is uploaded):

1. **Import portfolio JSON** — file picker.
2. **Drag & drop** the `.json` file anywhere on the page.
3. **Paste JSON** — expand the box, paste, load.
4. **URL / deep link** — paste a direct-download URL, or open the demo as
   `?portfolio=<url-encoded JSON URL>` (alias `?url=`). The URL is fetched
   by your browser, so it must allow CORS; a private Drive file will not.
   Never put a private portfolio URL in a shared link.

### Also accepted: hand-maintained export shape

Exports shaped like `{ "cashEur": …, "positions": [{ "symbol", "name",
"shares", "avgCost", "costCurrency", "isin", "purchases": [{ "shares",
"price", "fees" }] }] }` are normalized automatically: `cashEur` → cash in
EUR, `shares` → quantity, cost basis from purchases (price × shares + fees)
or `avgCost × shares`, venue/currency/quote symbol inferred from the ticker
suffix (`.DE` → Xetra/EUR, `.T` → TSE/JPY, bare ticker → Nasdaq/USD), and
FX to the base currency fetched from the quote provider. Explicit fields
always win over inference.
