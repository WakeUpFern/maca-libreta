# syntax=docker/dockerfile:1

FROM python:3.12-slim

# Pesos de Hugging Face en /hf (volumen laya-cache). Sin compilador de C,
# PyTorch no debe intentar compilar kernels Triton (ver docs/router/laya-spike.md, sección 1).
ENV PIP_NO_CACHE_DIR=1 \
    PYTHONUNBUFFERED=1 \
    TORCH_DISABLE_NATIVE_JIT=1 \
    HF_HOME=/hf \
    LAYA_PORT=8000

RUN pip install torch --index-url https://download.pytorch.org/whl/cpu \
    && pip install "laya[serve]==0.5.10"

RUN groupadd --system --gid 10001 laya \
    && useradd --system --uid 10001 --gid laya --home-dir /hf --shell /usr/sbin/nologin laya \
    && mkdir -p /hf \
    && chown laya:laya /hf

USER laya
WORKDIR /hf
EXPOSE 8000

# laya-serve sin LAYA_API_KEY dejaría el servicio abierto: el contenedor se niega a arrancar.
CMD ["sh", "-c", "[ -n \"$LAYA_API_KEY\" ] || { echo 'Falta LAYA_API_KEY' >&2; exit 1; }; exec laya-serve"]
