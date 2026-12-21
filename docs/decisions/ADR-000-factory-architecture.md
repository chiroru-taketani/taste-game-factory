# ADR-000: taste-game-factory アーキテクチャ決定記録

- **日付**: 2026-12-22
- **ステータス**: Accepted
- **決定者**: Orchestrator / factory-builder

## コンテキスト

ユーザーの趣味嗜好を継続的に取り込み、自分にとって最も面白いミニゲームを自律生成・改善する実験を行うにあたり、単発のゲーム制作ではなく「生成・検証・ピボットを繰り返せる工場基盤」を最初に構築する必要がある。

## 決定事項

### 1. Factory / Product 分離と Control / Execution Plane 分離
- 嗜好データ・方針・スコア推移・レポート等の意思決定ログは Obsidian Vault（Control Plane）に集約し、実行コード・生成ゲーム・検証ハーネスは `/Users/chiroru/Desktop/taste-game-factory/`（Execution Plane）に分離する。
- 生成ゲームは `games/gen-XXX-<slug>/` として世代管理し、共通基盤 `pipeline/` と明確に分離する。

### 2. 技術スタック: Web (TypeScript / Vite / Canvas / Web Audio) + Playwright
- ビルド・起動が高速で、ヘッドレスブラウザによる自動操作とスクリーンショット取得が容易な Web スタックを採用する。
- 音と手触りの同期（`CORE-01`, `CORE-03`）を実現するため、外部アセット依存を最小化した Canvas 2D 描画と Web Audio API シンセサイザーを基本とする。
- `AudioContext` が制限されるヘッドレス環境でもエラーを出さないよう安全にガードする。

### 3. 全ゲーム共通 Game Contract
- `pipeline/contract/tgf-contract.ts` に `window.__TGF__`（`TGFDebugHandle`）を定義し、外部ハーネスから状態取得・開始・リスタート・ミュート・乱数シード固定・推奨入力取得を行えるようにする。
- 必須 DOM セレクタとして常設ミュートボタン `[data-tgf-mute]` と開始ボタン `[data-tgf-start]` を契約化し、UI の有無と動作を自動検証可能にする。

### 4. Orchestrator + Swarm 運用体制
- Orchestrator（計画・判断）、Worker（実装）、Verifier（別系統モデルによる実測裏取り・視覚確認）に役割を分離し、実装者の自己採点バイアスを抑制する。

### 5. npm workspaces 採用
- ルート `package.json` で `"workspaces": ["games/*"]` を採用し、`typescript` / `vite` / `vitest` / `playwright` などの共通開発依存をルート単一の `node_modules` に集約することで、世代が増えてもディスク消費とセットアップ時間を抑える。

## 結果・影響

- 新世代ゲームは `games/_template` を複製して即座に開発・自動検証へ乗せられる。
- すべての世代が同一の Gate A / B / C 基準で比較・評価可能となる。
