FROM python:3.12-slim-bookworm
WORKDIR /worker
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt azure-cognitiveservices-speech==1.46.0 \
    && python -m playwright install --with-deps chromium --only-shell \
    && apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core libasound2 \
    && rm -rf /var/lib/apt/lists/*
COPY render ./render
ENV PYTHONUNBUFFERED=1 WORK_DIR=/tmp/lesson-studio
CMD ["python", "-m", "render.worker", "--once"]
