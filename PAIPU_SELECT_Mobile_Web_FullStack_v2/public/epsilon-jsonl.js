/* Convert the loaded Tenhou replay locally with Equim's convlog. */
(() => {
  'use strict';

  const script = new URL(document.currentScript.src);
  const bridge = new URL('./epsilon-convlog.js', script);
  const binary = new URL('./epsilon-convlog_bg.wasm', script);
  bridge.search = script.search;
  binary.search = script.search;
  let pending;

  async function converter() {
    pending ??= (async () => {
      const module = await import(bridge.href);
      await module.default({module_or_path: binary});
      return module.to_mjai_jsonl;
    })();
    try {
      return await pending;
    } catch {
      pending = undefined;
      throw new Error('JSONL 변환기를 불러오지 못했습니다.');
    }
  }

  function replayFromRounds(rounds, anonymous) {
    if (!rounds.length) throw new Error('먼저 패보를 불러오세요.');
    const source = rounds[0].source;
    const names = source.name;
    const members = JSON.stringify(names);
    const rule = {...source.rule};
    const ruleLabel = String(rule.disp || '');
    if (/南喰|東南|东南|半荘|半庄|반장|hanchan|south/i.test(ruleLabel)) rule.disp = 'South';
    const seen = new Set();
    const log = rounds.map(round => {
      const [wind, honba] = round.sourceLog[0];
      const key = `${wind}.${honba}`;
      if (JSON.stringify(round.source.name) !== members || seen.has(key)) {
        throw new Error('한 대국의 패보를 불러와 주세요.');
      }
      if (round.incompleteWin) throw new Error('화료 기록이 빠진 국은 JSONL로 변환할 수 없습니다.');
      seen.add(key);
      return round.sourceLog;
    });
    return {name: anonymous ? ['A', 'B', 'C', 'D'] : names, rule, log};
  }

  async function convert(rounds, anonymous) {
    const record = replayFromRounds(rounds, anonymous);
    const input = JSON.stringify(record);
    if (new TextEncoder().encode(input).length > 1024 * 1024) throw new Error('JSONL로 변환할 패보가 너무 큽니다.');
    const toJsonl = await converter();
    return toJsonl(input);
  }

  globalThis.PaipuEpsilon = Object.freeze({convert});
})();
