# The video maker as a container, for a Google Cloud Run Job.
# Build from this folder:  docker build -t lesson-worker .
# It makes every video that is waiting in the queue, then exits (so the cloud stops billing).
# Secrets are never baked in: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RENDER_TOKEN and APP_URL arrive as environment variables.
FROM python:3.12-slim-bookworm AS frames
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev
COPY fastframes /build/fastframes
RUN pip install --no-cache-dir --target /frames /build/fastframes

FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    WORK_DIR=/tmp/lesson-work

# Fonts: the captions are drawn in a bold system font, and the slides use Open Sans.
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-open-sans fonts-dejavu-core fontconfig \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
# The Kokoro voice (free, runs here). CPU-only PyTorch keeps the image about 1 GB smaller than the default build. The voice model
# is downloaded while the image is built and kept in /opt/hf, so a video never waits for a download (and offline mode makes sure
# it never tries). If this layer's pins ever stop resolving, the video maker still works: it falls back to the Microsoft voice.
COPY requirements-kokoro.txt .
RUN pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements-kokoro.txt \
 && python -m spacy download en_core_web_sm
ENV HF_HOME=/opt/hf
RUN python -c "from kokoro import KPipeline; p = KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M'); print(sum(1 for _ in p('Hello there.', voice='af_heart')), 'piece(s) made')" \
 && chmod -R a+rX /opt/hf
ENV HF_HUB_OFFLINE=1
# The system libraries Chromium needs. libatomic1 is for Playwright's bundled driver, which the slim image lacks.
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 \
 && playwright install-deps chromium \
 && rm -rf /var/lib/apt/lists/*
# Playwright's own Chromium. The download is retried because a dropped connection should not fail the whole build.
RUN for i in 1 2 3 4 5; do playwright install chromium && break; echo "download failed, retry $i"; sleep 10; done; \
    playwright install chromium \
 && chmod -R a+rX /ms-playwright

# Point captions at Open Sans Bold if it is there (the worker falls back to DejaVu Sans Bold otherwise).
RUN f="$(find /usr/share/fonts -name 'OpenSans-Bold.ttf' | head -1)"; \
    if [ -n "$f" ]; then echo "CAPTION_FONT=$f" > /etc/caption-font.env; else : > /etc/caption-font.env; fi

COPY --from=frames /frames/ /app/
COPY render ./render

# Not root: the video maker only needs to write to its own temporary folder.
RUN useradd --create-home --uid 1000 lesson && mkdir -p /tmp/lesson-work && chown lesson /tmp/lesson-work
USER lesson

# Sets CAPTION_FONT from the file above, then makes the waiting videos and exits.
ENTRYPOINT ["/bin/sh", "-c", "set -a; . /etc/caption-font.env; set +a; exec python -m render.worker --once"]
