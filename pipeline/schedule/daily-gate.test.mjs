import { describe, expect, it } from 'vitest';
import {
  buildCommandArgs,
  evaluateGateDecision,
  extractLatestReportFeedback,
  extractPendingInboxContent,
  getLocalWeekday,
  sha256,
} from './daily-gate.mjs';

const baseConfig = {
  timezone: 'Asia/Tokyo',
  quotaThresholdPercent: 30,
  fallbackImplementWeekday: 6,
  minAutoImplementIntervalDays: 6,
  collectModel: 'flash',
  implementModel: 'pro',
};

describe('daily-gate', () => {
  it('1. returns SKIP when inbox is empty on a weekday', () => {
    // 2026-12-23T21:00:00+09:00 is Wednesday (weekday = 3)
    const now = new Date('2026-12-23T21:00:00+09:00');
    expect(getLocalWeekday(now, baseConfig.timezone)).toBe(3);

    const decision = evaluateGateDecision({
      now,
      config: baseConfig,
      state: {},
      inboxChanged: false,
      reportChanged: false,
    });

    expect(decision.action).toBe('SKIP');
  });

  it('2. returns COLLECT when inbox has new content on a weekday', () => {
    const now = new Date('2026-12-23T21:00:00+09:00');
    const decision = evaluateGateDecision({
      now,
      config: baseConfig,
      state: {},
      inboxChanged: true,
      reportChanged: false,
    });

    expect(decision.action).toBe('COLLECT');
    const args = buildCommandArgs({
      action: decision.action,
      config: baseConfig,
      repoDir: '<REPO_ROOT>',
      obsidianProjectDir: '<OBSIDIAN_VAULT>/01_data/projects/taste-game-factory',
    });
    expect(args[0]).toBe('new-conversation');
    expect(args).toContain('--model=flash');
  });

  it('3. returns SKIP when inbox content hash matches lastInboxHash (prevents duplicate triggers)', () => {
    const now = new Date('2026-12-24T21:00:00+09:00'); // Thursday
    const pending = extractPendingInboxContent(`
## 未処理メモ
- [2026-12-24] 休符の後の爆発音が気持ちよかった
---
`);
    const hash = sha256(pending);
    const state = { lastInboxHash: hash };
    const inboxChanged = pending.length > 0 && hash !== state.lastInboxHash;

    expect(inboxChanged).toBe(false);
    const decision = evaluateGateDecision({
      now,
      config: baseConfig,
      state,
      inboxChanged,
      reportChanged: false,
    });
    expect(decision.action).toBe('SKIP');
  });

  it('4. returns IMPLEMENT_CHECK on Saturday 21:00 JST when no previous auto-implement exists', () => {
    // 2026-12-26T21:00:00+09:00 is Saturday (weekday = 6)
    const now = new Date('2026-12-26T21:00:00+09:00');
    expect(getLocalWeekday(now, baseConfig.timezone)).toBe(6);

    const decision = evaluateGateDecision({
      now,
      config: baseConfig,
      state: {},
      inboxChanged: false,
      reportChanged: false,
    });

    expect(decision.action).toBe('IMPLEMENT_CHECK');
    const args = buildCommandArgs({
      action: decision.action,
      config: baseConfig,
      repoDir: '<REPO_ROOT>',
      obsidianProjectDir: '<OBSIDIAN_VAULT>/01_data/projects/taste-game-factory',
    });
    expect(args[0]).toBe('new-conversation');
    expect(args).toContain('--model=pro');
  });

  it('5. returns SKIP (or COLLECT if changed) on Saturday 21:00 JST when only 3 days elapsed since last auto-implement', () => {
    const now = new Date('2026-12-26T21:00:00+09:00'); // Saturday
    const state = { lastAutoImplementAt: '2026-12-23T21:00:00+09:00' }; // 3 days ago

    const skipDecision = evaluateGateDecision({
      now,
      config: baseConfig,
      state,
      inboxChanged: false,
      reportChanged: false,
    });
    expect(skipDecision.action).toBe('SKIP');

    const collectDecision = evaluateGateDecision({
      now,
      config: baseConfig,
      state,
      inboxChanged: true,
      reportChanged: false,
    });
    expect(collectDecision.action).toBe('COLLECT');
  });

  it('6. returns IMPLEMENT_CHECK on Saturday 21:00 JST when 6 or more days elapsed since last auto-implement', () => {
    const now = new Date('2026-12-26T21:00:00+09:00'); // Saturday
    const state = { lastAutoImplementAt: '2026-12-20T21:00:00+09:00' }; // 6 days ago

    const decision = evaluateGateDecision({
      now,
      config: baseConfig,
      state,
      inboxChanged: false,
      reportChanged: false,
    });
    expect(decision.action).toBe('IMPLEMENT_CHECK');
  });

  it('7. extractPendingInboxContent ignores HTML comments and blank lines and extracts substantive text', () => {
    const emptyTemplate = `
# taste-inbox
## 未処理メモ

<!-- ここに雑メモを追記してください -->

---
## 取り込み済みログ
- old item
`;
    expect(extractPendingInboxContent(emptyTemplate)).toBe('');

    const filled = `
## 未処理メモ

<!-- コメント -->
- [2026-12-24] 16ビートの裏拍で光る演出が良い

  <!-- 複数行
  コメント -->
- [2026-12-24] ミュートボタンが常時見えていて安心した

---
## 取り込み済みログ
`;
    expect(extractPendingInboxContent(filled)).toBe(
      '- [2026-12-24] 16ビートの裏拍で光る演出が良い\n- [2026-12-24] ミュートボタンが常時見えていて安心した'
    );
  });

  it('8. extractLatestReportFeedback distinguishes unfilled template from user-filled feedback', () => {
    const unfilledTemplate = `
## 7. ユーザー反応記入欄

- **面白さスコア (1〜5)**: （未記入）
- **Probe A 評価（空間音ハメのタイミング把握しやすさ 1〜5 / コメント）**: （未記入）
- **Probe B 評価（シネマティック緊張感トーンの適合度 1〜5 / コメント）**: （未記入）
- **笑い・シュール感の過不足**: （適切 / 足りない / 過剰 ＋ 一言）
- **刺さった点**:
- **AI の解釈違い・冷めた点**:

## 8. 予測誤差分析（Prediction Error Analysis — プレイ後追記枠）
`;
    expect(extractLatestReportFeedback(unfilledTemplate)).toBe('');

    const filledReport = `
## 7. ユーザー反応記入欄

- **面白さスコア (1〜5)**: 4
- **Probe A 評価（空間音ハメのタイミング把握しやすさ 1〜5 / コメント）**: （未記入）
- **笑い・シュール感の過不足**: （適切 / 足りない / 過剰 ＋ 一言）
- **刺さった点**: 休符の後の斬撃が気持ちいい
- **AI の解釈違い・冷めた点**:

## 8. 予測誤差分析（Prediction Error Analysis — プレイ後追記枠）
`;
    expect(extractLatestReportFeedback(filledReport)).toBe(
      '- **面白さスコア (1〜5)**: 4\n- **刺さった点**: 休符の後の斬撃が気持ちいい'
    );
  });
});
