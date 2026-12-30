# Price sources

No API keys are stored in this repository. The default provider needs none.

## Default: Stooq (free, no key)

`src/quotes.js` calls Stooq's CSV endpoint
(`https://stooq.com/q/l/?f=sd2t2ohlcv&h&e=csv&s=SYMBOL`).

- **Cost/keys:** free, no registration, no key.
- **Delay:** daily/intraday data is delayed; treat prices as indicative,
  not execution-grade. The UI always shows quote age and flags staleness.
- **Symbols:** Stooq has its own symbol conventions (for example US
  tickers often take a `.us` suffix). Map each position with
  `quoteSymbol` in your portfolio JSON; unmapped positions are reported
  as missing rather than guessed.
- **Limits:** no published SLA or rate limit; be polite. The auto-refresh
  toggle defaults to 15s — do not hammer a free service at 15s for dozens
  of symbols. If Stooq is down or blocks the request, positions simply
  show as missing a quote.
- **Coverage:** good for US listings and many European ones; some ETFs,
  off-exchange venues (Tradegate/LS prints) and Japanese listings may be
  absent or stale. The venue shown is the one you declare per position.

## Alternatives (bring your own key, keep it out of git)

If you need real-time or venue-exact prints, fork `src/quotes.js` and plug
in a provider you have rights to use — for example your broker's API, or a
market-data vendor with a free tier. Rules that keep this project safe to
publish:

- Read keys from user input or local storage at runtime, never from a
  committed file.
- Respect the provider's terms on redistribution and refresh rates; the
  auto-refresh interval exists so you can stay inside them.
- Keep the “missing quote” behaviour: a stale or absent price must be
  labelled, never silently replaced with an invented number.

Unofficial endpoints of large finance portals change without notice and
often forbid this use in their terms, so they are not the default here.
