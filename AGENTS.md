# 開発スタイル

TDD で開発する（探索 → Red → Green → Refactoring）。
KPI やカバレッジ目標が与えられたら、達成するまで試行する。
不明瞭な指示は質問して明確にする。

# コード設計

- 関心の分離を保つ
- 状態とロジックを分離する
- 可読性と保守性を重視する

# ツール

- VCS: jj を優先するが、jj で初期化されていないプロジェクトは git を使う
- Node, bun, Go は mise で管理

# VCS 運用

- 変更を行ったら、最終報告前に working-copy commit へ内容に合った説明を `jj describe -m "..."` で設定する
- `jj describe` 後は `jj new` で新しい空の working-copy commit へ移り、完了した変更と次の作業を分ける
