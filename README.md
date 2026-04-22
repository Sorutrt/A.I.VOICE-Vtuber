# AkaneLive

喋った音声を STT で文字にして、そのまま A.I.VOICE Editor に渡し、A.I.VOICE アプリ自身に再生させる headless 配信用ツールです。

ブラウザー UI は使いません。口パクは AkaneLive が `MouthOpen` を注入するのではなく、A.I.VOICE の再生音を VTube Studio のリップシンク入力へ入れて同期します。

## 必要なもの

- Windows
- Node.js 24.15.0 (`mise install` で管理)
- Python 3.12.12 (`winax` build 用)
- ffmpeg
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

操作:

- Enter: 録音開始
- もう一度 Enter: 録音停止して `STT -> A.I.VOICE再生`
- `q`: 終了

## A.I.VOICE Editor

AkaneLive は A.I.VOICE Editor API の `TtsControl.Play()` を使います。WAV保存はしません。

`AIVOICE_VOICE_PRESET` にプリセット名を入れると既定値にできます。

## マイク

録音は ffmpeg の OpenAL 入力を使います。既定では `-f openal -i ""` で既定の録音デバイスを使います。

必要ならマイク名を指定します。

```powershell
$env:AKANELIVE_MIC_DEVICE = "Microphone Array"
mise exec -- npm run dev
```

デバイス一覧は次で確認できます。

```powershell
ffmpeg -hide_banner -f openal -list_devices true -i dummy
```

dshow を使いたい場合だけ backend を切り替えます。

```powershell
$env:AKANELIVE_AUDIO_BACKEND = "dshow"
$env:AKANELIVE_MIC_DEVICE = "Microphone Array"
mise exec -- npm run dev
```

## VTube Studio 口パク

A.I.VOICE の音を VTube Studio が聞ける入力へ流してください。

おすすめ:

1. VB-CABLE / VoiceMeeter などの仮想オーディオを入れる
2. A.I.VOICE Editor の出力先を仮想ケーブルへ向ける
3. VTube Studio のリップシンク入力を仮想ケーブル側にする
4. OBS には VTube Studio の映像と、同じ A.I.VOICE 音声経路を入れる

環境に Stereo Mix / What U Hear がある場合は、それを VTube Studio の入力にしても構いません。

## STT

既定では `tools/moonshine-voice/moonshine_voice_cli.py` を `uv run --project` で起動します。

環境変数:

- `MOONSHINE_VOICE_UV_PROJECT`: Moonshine Voice プロジェクトのパス
- `MOONSHINE_VOICE_UV_BIN`: `uv` の実行ファイル名またはパス
- `MOONSHINE_VOICE_BIN`: CLI を直接指定する場合の実行ファイル
- `MOONSHINE_VOICE_UV_PYTHON`: uv に渡す Python バージョン。未指定時は `3.12.12`
- `MOONSHINE_VOICE_ARGS`: 追加引数
- `MOONSHINE_VOICE_TIMEOUT_SEC`: STT timeout 秒数

初回セットアップ:

```powershell
uv sync --project .\tools\moonshine-voice --python 3.12.12
uv run --project .\tools\moonshine-voice --python 3.12.12 python -m moonshine_voice.download --language ja
```

## テスト

```powershell
mise exec -- npm test
mise exec -- npm run build
```
