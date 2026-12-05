# syntax=docker/dockerfile:1
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install --timeout 30 --retries 3 --disable-pip-version-check --prefer-binary -r requirements.txt
COPY . .
USER 10001
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
