FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HOME=/data \
    PORT=10000

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential git curl ffmpeg libsndfile1 libgl1 libglib2.0-0 \
    libportaudio2 libasound2 \
    && rm -rf /var/lib/apt/lists/*

RUN python -m pip install --no-cache-dir --upgrade pip \
    && python -m pip install --no-cache-dir thirtytutors \
    && python -m pip install --no-cache-dir webrtcvad-wheels \
    && python -m pip install --no-cache-dir --no-deps resemblyzer

WORKDIR /app
COPY start.sh /app/start.sh
RUN chmod +x /app/start.sh && mkdir -p /data

EXPOSE 10000
CMD ["/app/start.sh"]
