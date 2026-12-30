import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
test('workflows declare permissions, concurrency and timeouts', () => {
  for (const f of ['ci.yml','android-widget.yml','quotes.yml','history-news.yml']) {
    const y = readFileSync(`.github/workflows/${f}`, 'utf8');
    assert.match(y, /permissions:/, f);
    assert.match(y, /concurrency:/, f);
    assert.match(y, /timeout-minutes:/, f);
  }
});
