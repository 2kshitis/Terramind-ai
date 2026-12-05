# syntax=docker/dockerfile:1
FROM python:3.12-slim
WORKDIR /app
COPY requirements-core.txt requirements.txt ./
RUN --mount=type=cache,target=/root/.cache/pip pip install --timeout 30 --retries 3 --disable-pip-version-check --prefer-binary -r requirements-core.txt
ARG INSTALL_ML=0
RUN --mount=type=cache,target=/root/.cache/pip if [ "$INSTALL_ML" = "1" ]; then pip install --timeout 30 --retries 3 --prefer-binary -r requirements.txt; fi
COPY . .
USER 10001
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
