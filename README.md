# AkaneLive

喋った音声を STT で文字にして、そのまま A.I.VOICE に渡し、生成された声に合わせて VTube Studio の `MouthOpen` を動かすローカル配信用ツールです。

## 必要なもの

- Windows
- Node.js 24.15.0 (`mise install` で管理)
- A.I.VOICE Editor
- VTube Studio
- Moonshine Voice の日本語 STT 環境

## 起動

```powershell
mise trust
mise install
mise exec -- npm install --include=optional
mise exec -- npm run dev
```

ブラウザで `http://localhost:3780` を開きます。

## A.I.VOICE Editor

A.I.VOICE Editor 側で音声保存時の確認ダイアログを出さない設定にしてください。音声ファイルは backend が `voice/generated` を渡して保存します。

`AIVOICE_VOICE_PRESET` にプリセット名を入れると既定値にできます。画面の Voice Preset に入力した値がある場合はそちらを優先します。

## VTube Studio

VTube Studio の Plugin API を有効化し、画面の「VTube Studio 接続」を押します。初回は VTube Studio 側で AkaneLive の認証を許可してください。

## STT

既定では `tools/moonshine-voice/moonshine_voice_cli.py` を `uv run --project` で起動します。

環境変数:

- `MOONSHINE_VOICE_UV_PROJECT`: Moonshine Voice プロジェクトのパス
- `MOONSHINE_VOICE_UV_BIN`: `uv` の実行ファイル名またはパス
- `MOONSHINE_VOICE_BIN`: CLI を直接指定する場合の実行ファイル
- `MOONSHINE_VOICE_ARGS`: 追加引数
- `MOONSHINE_VOICE_TIMEOUT_SEC`: STT timeout 秒数

## テスト

```powershell
mise exec -- npm test
```
