# moonshine-voice CLI

Thin wrapper for transcribing WAV files with `moonshine-voice`.

## Setup

```powershell
uv sync --project .\tools\moonshine-voice --python 3.12.12
uv run --project .\tools\moonshine-voice --python 3.12.12 python -m moonshine_voice.download --language ja
```

## Run

```powershell
uv run --project .\tools\moonshine-voice --python 3.12.12 python .\tools\moonshine-voice\moonshine_voice_cli.py --language ja .\voice\sample.wav
```
