# 新規案件用プロジェクトテンプレート

このフォルダを新しい案件のフォルダへ丸ごとコピーして使う。隠しフォルダの `.claude/` もコピーする。

## 最初の設定

1. コピー先のフォルダをCodexまたはClaude Codeで開き、新しいチャットを始める。
2. 最初の応答でAIがプロジェクト名・目的・対応範囲・技術・環境・制約を質問するので回答する。未定の項目は「未定」でよい。
3. AIが回答をもとに `AGENTS.md` と `CLAUDE.md` を同じ内容で更新し、フォルダ構成・`.gitignore`・引継ぎメモ・配布用ファイルも整える。
4. 設定後は「初期設定状態: 設定済み」になり、次のチャットでは同じ初回質問を繰り返さない。

フォルダをコピーするだけでは質問は始まらない。コピー先でAIとの会話を開始し、指示ファイルが読み込まれた最初の応答で質問するルール。テンプレート自体の整備を依頼した場合は、初期設定を行わず「未設定」のまま維持する。

## AIごとの指示ファイル

| 利用先 | ファイル | 読み込み方 |
|---|---|---|
| Claude Code | `CLAUDE.md` | プロジェクトの指示として自動で読み込む |
| Codex | `AGENTS.md` | コピー先のフォルダをプロジェクトとして開き、新しいチャットを開始すると自動で読み込む |
| 通常のChatGPTチャット | `output/` 内のファイル | `system_prompt.md` の本文を貼り付け、`AGENTS.md` と `_handoffs.md`、必要な `commands/` のファイルを添付する |

`AGENTS.md` は `CLAUDE.md` と同じ内容。ルールを変更するときは両方を更新する。`output/` の配布用ファイルも、渡す前に最新の内容へ更新する。

通常のChatGPTチャットは、パソコン内のこのフォルダを自動では読み込まないため、ファイルの添付が必要。

## 詳細手順と引継ぎ

- 要件確認・設計レビュー・テスト設計の手順は `.claude/commands/` のMarkdownを共用する。Codexには「要件確認の手順に沿って確認して」のように依頼する。Claude用のスラッシュコマンドをCodexに登録する設定ではない。
- `output/` だけを渡す場合は、同梱の `commands/` を参照する。
- `CLAUDE.md` と `AGENTS.md` に記載されている「リリース前確認」は、現時点では手順ファイルが未作成。
- 引継ぎは両方のAIで同じ `_handoffs.md` を使う。新しい案件では、このテンプレート整備の記録を案件の内容に置き換える。
- `.claude/settings.json` の終了時リマインダーはClaude Code用。Codexでは `AGENTS.md` の引継ぎ更新ルールとして扱う。

## フォルダ構成

```text
プロジェクトルート/
├── AGENTS.md              # Codex用の指示
├── CLAUDE.md              # Claude Code用の指示（同じ内容）
├── README.md              # この説明
├── _handoffs.md           # 共通の引継ぎ
├── .gitignore
├── .claude/
│   ├── settings.json
│   └── commands/          # 共通で参照する詳細手順
├── docs/
│   ├── requirements/
│   ├── design/
│   └── tasks/
├── src/
│   ├── frontend/
│   ├── backend/
│   └── api/
└── output/                # チャットに渡すための配布用ファイル
    ├── AGENTS.md
    ├── CLAUDE.md
    ├── _handoffs.md
    ├── system_prompt.md
    └── commands/
```

Codexの自動読み込みについては、[OpenAI公式ドキュメント](https://developers.openai.com/codex/guides/agents-md/)を参照。
