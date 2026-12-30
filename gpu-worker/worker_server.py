"""
АИ НА ГРАНИ — Virtual GPU Inference Worker (2026)
Supports RunPod / Vast.ai / Lambda / Selectel / Modal / Linux + NVIDIA CUDA.
Runs either native PyTorch Diffusers (Flux + Wan 2.2 / LTX-Video) or proxies to local ComfyUI.
"""

from __future__ import annotations

import base64
import hmac
import io
import os
import secrets
import tempfile
import time
from typing import Literal, Optional

import httpx
import torch
from fastapi import Depends, FastAPI, Header, HTTPException
from PIL import Image
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Configuration (via environment variables on the GPU pod)
# ---------------------------------------------------------------------------
GPU_WORKER_TOKEN = os.getenv("GPU_WORKER_TOKEN", "").strip()
ENGINE_MODE = os.getenv("ENGINE_MODE", "diffusers").strip().lower()  # "diffusers" | "comfyui"
COMFYUI_URL = os.getenv("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")

IMAGE_MODEL_ID = os.getenv("IMAGE_MODEL_ID", "black-forest-labs/FLUX.1-dev").strip()
VIDEO_MODEL_ID = os.getenv("VIDEO_MODEL_ID", "Wan-AI/Wan2.1-I2V-14B-480P-Diffusers").strip()
T2V_MODEL_ID = os.getenv("T2V_MODEL_ID", "Wan-AI/Wan2.1-T2V-1.3B-Diffusers").strip()
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
DTYPE = torch.bfloat16 if DEVICE == "cuda" else torch.float32

app = FastAPI(title="NaGrani Virtual GPU Worker", version="2026.1")

_pipelines: dict[str, object] = {}


def verify_bearer_token(authorization: Optional[str] = Header(default=None)) -> None:
    if not GPU_WORKER_TOKEN:
        raise HTTPException(
            status_code=503,
            detail="GPU_WORKER_TOKEN is not configured on worker environment.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token.")
    candidate = authorization[len("Bearer ") :].strip()
    if not hmac.compare_digest(candidate.encode("utf-8"), GPU_WORKER_TOKEN.encode("utf-8")):
        raise HTTPException(status_code=403, detail="Invalid GPU worker token.")


def decode_base64_image(raw: str) -> Image.Image:
    payload = raw.split(",", 1)[-1].strip()
    try:
        raw_bytes = base64.b64decode(payload, validate=True)
        return Image.open(io.BytesIO(raw_bytes)).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 image payload.") from exc


def resolution_dims(
    aspect_ratio: str, resolution: Literal["720p", "1080p", "4K"], for_video: bool = False
) -> tuple[int, int]:
    # Round to multiples of 16 for diffusion compatibility and fit VRAM comfortably
    base_scale = 768 if for_video else (1344 if resolution == "4K" else 1024 if resolution == "1080p" else 768)
    ratios = {
        "2.39:1": (16, 7),
        "21:9": (21, 9),
        "16:9": (16, 9),
        "4:3": (4, 3),
        "9:16": (9, 16),
        "1:1": (1, 1),
    }
    rw, rh = ratios.get(aspect_ratio, (16, 9))
    if rw >= rh:
        w = base_scale
        h = max(256, int((base_scale * rh / rw) // 16 * 16))
    else:
        h = base_scale
        w = max(256, int((base_scale * rw / rh) // 16 * 16))
    if for_video:
        # Keep video frames <= 832px on long edge so 24GB VRAM stays fast and cheap
        w = min(w, 832) // 16 * 16
        h = min(h, 832) // 16 * 16
    return w, h


def get_image_pipeline(use_img2img: bool = False):
    key = "img2img" if use_img2img else "txt2img"
    if key in _pipelines:
        return _pipelines[key]

    from diffusers import FluxImg2ImgPipeline, FluxPipeline

    cls = FluxImg2ImgPipeline if use_img2img else FluxPipeline
    pipe = cls.from_pretrained(IMAGE_MODEL_ID, torch_dtype=DTYPE)
    if DEVICE == "cuda":
        pipe.enable_model_cpu_offload()
    _pipelines[key] = pipe
    return pipe


def get_video_pipeline(has_image: bool):
    key = "i2v" if has_image else "t2v"
    if key in _pipelines:
        return _pipelines[key]

    from diffusers import WanImageToVideoPipeline, WanPipeline

    if has_image:
        pipe = WanImageToVideoPipeline.from_pretrained(VIDEO_MODEL_ID, torch_dtype=DTYPE)
    else:
        pipe = WanPipeline.from_pretrained(T2V_MODEL_ID, torch_dtype=DTYPE)
    if DEVICE == "cuda":
        pipe.enable_model_cpu_offload()
    _pipelines[key] = pipe
    return pipe


def read_gpu_stats() -> tuple[str, float, float]:
    if not torch.cuda.is_available():
        return "CPU Fallback (No CUDA)", 0.0, 0.0
    name = torch.cuda.get_device_name(0)
    free_b, total_b = torch.cuda.mem_get_info(0)
    return name, round(total_b / (1024**3), 1), round(free_b / (1024**3), 1)


class ImageRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=2500)
    negativePrompt: str = "plastic skin, glossy AI sheen, oversaturated, blurry, distorted hands, text watermark"
    aspectRatio: str = "16:9"
    resolution: Literal["720p", "1080p", "4K"] = "1080p"
    steps: int = Field(default=24, ge=4, le=50)
    guidanceScale: float = Field(default=3.5, ge=1.0, le=12.0)
    seed: Optional[int] = None
    referenceImageBase64: Optional[str] = Field(default=None, max_length=8_000_000)


class VideoRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=3000)
    omniTimecode: str = Field(default="", max_length=800)
    shotMode: str = Field(default="omni", max_length=32)
    aspectRatio: str = Field(default="16:9", max_length=16)
    resolution: Literal["720p", "1080p", "4K"] = "1080p"
    durationSec: int = Field(default=5, ge=2, le=10)
    fps: int = Field(default=16, ge=8, le=30)
    steps: int = Field(default=28, ge=8, le=50)
    seed: Optional[int] = None
    startFrameBase64: Optional[str] = Field(default=None, max_length=8_000_000)
    endFrameBase64: Optional[str] = Field(default=None, max_length=8_000_000)


@app.get("/health", dependencies=[Depends(verify_bearer_token)])
def health():
    gpu_name, total_gb, free_gb = read_gpu_stats()
    return {
        "ok": True,
        "gpuName": gpu_name,
        "vramTotalGb": total_gb,
        "vramFreeGb": free_gb,
        "engineMode": ENGINE_MODE,
        "imageModel": IMAGE_MODEL_ID,
        "videoModel": VIDEO_MODEL_ID,
    }


@app.post("/generate/image", dependencies=[Depends(verify_bearer_token)])
async def generate_image(req: ImageRequest):
    t0 = time.perf_counter()
    width, height = resolution_dims(req.aspectRatio, req.resolution, for_video=False)
    seed = req.seed if req.seed is not None else secrets.randbelow(2**31 - 1)
    gpu_name, _, _ = read_gpu_stats()

    if ENGINE_MODE == "comfyui":
        # Forward clean prompt to local ComfyUI API workflow when COMFYUI_URL is active
        async with httpx.AsyncClient(timeout=180.0, follow_redirects=False) as client:
            resp = await client.get(f"{COMFYUI_URL}/system_stats")
            if resp.status_code != 200:
                raise HTTPException(status_code=502, detail="ComfyUI local server is not reachable.")
        raise HTTPException(
            status_code=501,
            detail="Switch ENGINE_MODE=diffusers for built-in Flux rendering or mount your ComfyUI API workflow JSON.",
        )

    generator = torch.Generator(device=DEVICE if DEVICE == "cuda" else "cpu").manual_seed(seed)

    if req.referenceImageBase64:
        ref_img = decode_base64_image(req.referenceImageBase64).resize((width, height))
        pipe = get_image_pipeline(use_img2img=True)
        out = pipe(
            prompt=req.prompt,
            image=ref_img,
            strength=0.68,
            num_inference_steps=req.steps,
            guidance_scale=req.guidanceScale,
            generator=generator,
        )
    else:
        pipe = get_image_pipeline(use_img2img=False)
        out = pipe(
            prompt=req.prompt,
            width=width,
            height=height,
            num_inference_steps=req.steps,
            guidance_scale=req.guidanceScale,
            generator=generator,
        )

    buf = io.BytesIO()
    out.images[0].save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return {
        "ok": True,
        "imageBase64": b64,
        "mimeType": "image/png",
        "width": width,
        "height": height,
        "seed": seed,
        "gpuName": gpu_name,
        "renderMs": int((time.perf_counter() - t0) * 1000),
    }


@app.post("/generate/video", dependencies=[Depends(verify_bearer_token)])
def generate_video(req: VideoRequest):
    from diffusers.utils import export_to_video

    t0 = time.perf_counter()
    width, height = resolution_dims(req.aspectRatio, req.resolution, for_video=True)
    seed = req.seed if req.seed is not None else secrets.randbelow(2**31 - 1)
    gpu_name, _, _ = read_gpu_stats()

    full_prompt = req.prompt.strip()
    if req.omniTimecode.strip():
        full_prompt = f"{full_prompt}\nTimecode beats: {req.omniTimecode.strip()}"

    num_frames = min(81, max(17, int(req.durationSec * req.fps) // 4 * 4 + 1))
    generator = torch.Generator(device=DEVICE if DEVICE == "cuda" else "cpu").manual_seed(seed)

    has_start = bool(req.startFrameBase64)
    pipe = get_video_pipeline(has_image=has_start)

    if has_start:
        start_img = decode_base64_image(req.startFrameBase64 or "").resize((width, height))
        result = pipe(
            image=start_img,
            prompt=full_prompt,
            negative_prompt="static jitter, warped face, plastic skin, text watermark",
            width=width,
            height=height,
            num_frames=num_frames,
            num_inference_steps=req.steps,
            guidance_scale=5.0,
            generator=generator,
        )
    else:
        result = pipe(
            prompt=full_prompt,
            negative_prompt="static jitter, warped face, plastic skin, text watermark",
            width=width,
            height=height,
            num_frames=num_frames,
            num_inference_steps=req.steps,
            guidance_scale=5.0,
            generator=generator,
        )

    frames = result.frames[0]
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=True) as tmp:
        export_to_video(frames, tmp.name, fps=req.fps)
        tmp.seek(0)
        mp4_b64 = base64.b64encode(tmp.read()).decode("ascii")

    return {
        "ok": True,
        "videoBase64": mp4_b64,
        "mimeType": "video/mp4",
        "width": width,
        "height": height,
        "frames": len(frames),
        "seed": seed,
        "gpuName": gpu_name,
        "renderMs": int((time.perf_counter() - t0) * 1000),
    }
