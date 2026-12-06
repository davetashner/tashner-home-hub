# Mac Studio model endpoints (hub-rv0.1)

What runs on the Mac Studio, how the hub calls it, and what each call costs.
Surveyed 2026-12-05 on the Studio itself (M5 Ultra, 256 GB unified memory).
The hub code in `src/lib/server/ai/` (hub-rv0.6) is written against this
contract.

This file is public: it has no addresses, hostnames, keys or family data.
Endpoints are written as the `HUB_AI_*` env vars the hub reads.

## Summary

| Modality | Model (licence) | Served by | Callable over the LAN today? | Reference job | Time | Peak memory |
|---|---|---|---|---|---|---|
| Text | GLM 5.3 Flash, 320B MoE / 18B active, UD-IQ4_XS GGUF (MIT) | llama-swap → llama-server | **Yes**: OpenAI-compatible, bearer key | 50-token JSON answer | 3.4 s (`reasoning_effort: low`) / 9.2 s (default `high`) | ~170 GB resident while loaded |
| Text (small) | Gemma 4 12B Q4_K_M (Apache-2.0) | llama-swap → llama-server | Yes, but **reserved** (see below) | — | — | ~10 GB |
| Vision | **none installed** | — | No | — | — | — |
| Image | FLUX.2 klein 4B (Apache-2.0), Z-Image-Turbo (Apache-2.0), Qwen-Image-2512 (Apache-2.0) | mflux CLI (MLX) | **No**: CLI only | 1536×864, 8-bit | klein 4.7 s · Z-Image 12.7 s · Qwen 135 s (median of 3) | not recorded |
| Image edit | FLUX.2 klein 4B edit (Apache-2.0) | mflux CLI | No | 1024², 30 steps | not recorded | not recorded |
| Video | Wan 2.2 TI2V-5B (Apache-2.0), text- or image-to-video | mlx-video CLI | No | 5 s, 1280×704, 24 fps, 40 steps, silent | **745–755 s** | 17–21 GB |
| Music | ACE-Step 1.5, XL SFT DiT + 4B LM (MIT) | Python script | No | 60 s, 48 kHz stereo WAV, 50 steps | 30–42 s + 24 s model load | not recorded |
| 3D | TRELLIS.2-4B (MIT; uses DINOv3, own licence) | trellis2mlx CLI (MLX) | No | image → GLB, res 1024, 12 steps | ~170 s | not recorded |
| 3D (alt.) | Hunyuan3D 2.1 (Tencent community licence, excludes EU/UK/KR) | Python | No | image → GLB | ~75 s | ~10 GB texture stage |
| Text-to-speech | **none installed** | — | No | — | — | — |
| Speech-to-text | **none installed** | — | No | — | — | — |

Timings were measured while a video render was running on the same
machine, so the text numbers in particular are pessimistic. Re-measure
when the Studio is idle and update this table.

## Answers to the five questions

**(a) Does GLM 5.3 Flash read images?** No. llama-server reports
`modalities: {vision: false}` for both loaded models, and no `mmproj`
projector files are installed. hub-rv0.2 (flyer → events) and hub-rv0.4
(photo curation) need a vision model first. Gemma 4 is multimodal, so adding
its projector to a separate llama-swap entry is probably the cheapest
route.

**(b) Is there a TTS model?** No. Story time, the spoken briefing and the
recap voice-over need one installed first.

**(c) Can the hub reach it, and does it come back after a reboot?** From
inside the hub container on the tower, `GET <text endpoint>/v1/models` returns
401 (reachable; key required). Only the text endpoint (and Open WebUI) listen
on the LAN: image, video, music and 3D have no network service at all.
llama-swap and Open WebUI are per-user **LaunchAgents**, so they start only
after that user logs in. The Studio needs automatic login (or the agents
moved to LaunchDaemons) to come back unattended after a power cut.

**(d) What can run at once?** GLM (~170 GB) and the Gemma approver (~10 GB)
are pinned together, which leaves roughly 70 GB for everything else. A
video job peaks at 21 GB. Recommended limits:

- **One heavy media job at a time** (image, video, music, 3D), enforced
  by the hub queue (hub-rv0.7) and again by the media service.
- **Text: one request at a time.** GLM runs with `--parallel 1`, and the
  same model also serves coding agents on the Studio. A hub request can
  wait behind a long agent generation. See "Text endpoint" below.
- GLM unloads after 1 h idle (`ttl: 3600`) to free memory, and reloading
  can take minutes (llama-swap allows 900 s). Treat a cold model as
  "slow", not "down".

**(e) Where does ffmpeg run?** Not in the hub container (Debian bookworm,
no ffmpeg). The Studio has Homebrew's ffmpeg 9.1 (in `/opt/homebrew/bin`,
which is not on a non-interactive shell's PATH, so the service should use
the full path) with `libx265`, `hevc_videotoolbox` and `aac`, which is
everything the recap needs (HEVC + AAC for the Pi). **Decision: video assembly happens on the Studio, inside
the media service**, so the hub image stays small and arch-neutral.
Wan 2.2 writes H.264, so the service re-encodes anything meant for the Pi
to HEVC.

## Text endpoint

- **Protocol:** OpenAI Chat Completions at `$HUB_AI_TEXT_URL/chat/completions`
  (`HUB_AI_TEXT_URL` ends in `/v1`). Header `Authorization: Bearer $HUB_AI_TEXT_KEY`.
- **Model id:** `$HUB_AI_TEXT_MODEL` (today `glm-5.3-flash`).
- **Reasoning:** GLM returns its thinking in `message.reasoning_content` and
  the answer in `message.content`. The model defaults to `reasoning_effort:
  high`. For hub requests send
  `"chat_template_kwargs": {"reasoning_effort": "low"}`, which cut a
  small JSON answer from 9.2 s to 3.4 s with the same output.
- **Structured output:** ask for JSON only and validate it in the hub. Don't
  rely on server-side JSON mode.
- **Health:** `GET $HUB_AI_TEXT_URL/models` (cheap, needs the key).
  llama-swap's `GET /running` shows whether the model is loaded (warm) or
  will need a cold load.
- **Contention (follow-up):** give the hub its own llama-swap entry (same
  GGUF with `--parallel 2`, or a smaller model) so family requests never
  queue behind a coding agent. The Gemma 4 12B approver must **not** be used
  by the hub: it gates agent tool calls on the Studio and has a temperature
  and context tuned for that job.

## Media service (to build: hub-rv0.24)

Image, video, music and 3D only run as scripts today. A small native
HTTP service on the Studio will wrap them. Its code lives in the Studio's
own (private) repo, not here. This repo owns only the contract below,
which the hub adapters (hub-rv0.6) are written against:

- `POST /jobs` with `{kind, params, idempotencyKey}` → `202 {id}`.
  `kind` ∈ `image`, `image-edit`, `video`, `music`, `model3d`, `assemble`
  (ffmpeg recap), and later `tts` and `vision`.
- `GET /jobs/:id` → `{status: queued|running|succeeded|failed, progress 0-1,
  error?, outputs: [{name, mime, bytes, sha256}]}`.
- `GET /jobs/:id/outputs/:name` streams the file. The hub copies it into its
  own data volume, then calls `DELETE /jobs/:id`.
- `GET /health` → per-kind `{available, model, busy}`. No key needed, and
  it never loads a model.
- Bearer key `$HUB_AI_MEDIA_KEY`. Base URL `$HUB_AI_MEDIA_URL`.
- Runs one heavy job at a time, keeps a model warm for a few minutes after
  a job, then unloads it so GLM keeps its memory.

## Env vars (hub)

| Var | Example | Notes |
|---|---|---|
| `HUB_AI` | `on` / `off` / `fake` | `fake` = deterministic provider for tests and dev |
| `HUB_AI_TEXT_URL` | `http://studio.local:8080/v1` | must resolve to a private address |
| `HUB_AI_TEXT_KEY` | `sk-…` | runtime `.env` only, never committed |
| `HUB_AI_TEXT_MODEL` | `glm-5.3-flash` | |
| `HUB_AI_VISION_MODEL` | *(unset until installed)* | same endpoint as text |
| `HUB_AI_MEDIA_URL` | `http://studio.local:<port>` | media service |
| `HUB_AI_MEDIA_KEY` | `…` | runtime `.env` only |

## Timeouts (hub defaults)

Per request, not per job. Media jobs are submitted and then polled, so a
long render never holds a connection open.

| Call | Timeout | Reason |
|---|---|---|
| Health check | 3 s | |
| Text (warm) | 60 s | ~20 tokens/s under load. Reply limit 1,000 tokens |
| Text (cold load) | treat as "warming up", retry with backoff for up to 15 min | llama-swap reload |
| Media submit / poll | 10 s | |
| Job deadline: image | 5 min | Qwen-Image takes 135 s, klein 5 s |
| Job deadline: music | 5 min | |
| Job deadline: 3D | 15 min | |
| Job deadline: video | 30 min | 5 s clip takes ~12.5 min |

## What this means for the planned features

- **Video can never be interactive.** "Make it move" (hub-rv0.19) shows
  "ready in about 15 minutes" and notifies when done. The Sunday recap
  (hub-rv0.10) is a slideshow of stills with at most 1–2 generated clips,
  made in the nightly window.
- **Image:** FLUX.2 klein (5 s) is the interactive choice for avatars and
  reward art. Qwen-Image (135 s) suits nightly wall art.
- **3D:** TRELLIS.2 meshes come out around 1M triangles, 46 MB and **not
  watertight**. The service must reduce them for the web (≤ 50k triangles)
  and repair them before an STL export (hub-rv0.20/21). Prefer TRELLIS.2 over
  Hunyuan3D because of Hunyuan's licence limits.
- **Music:** ~40 s for a 60 s track, so the timer-song library (hub-rv0.15)
  makes about 36 tracks in under 30 minutes a night.
- **Text:** with `reasoning_effort: low`, quick add (hub-rv0.3) can meet p50
  < 3 s on an idle Studio. That must be verified with its eval script.
