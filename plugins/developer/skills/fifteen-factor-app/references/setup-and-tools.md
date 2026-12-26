# Setup and Tools Reference

Starter configuration per stack for implementing the factors. Tool choices for telemetry and security are in [modern-extensions.md](modern-extensions.md) (factors XIV and XV); the log pipeline is in [original-factors.md](original-factors.md) (factor XI).

---

## Java/Spring Framework Stack

### Recommended Tools

Use the current release of each unless the project pins one.

| Tool | Version | Required |
|------|---------|----------|
| JDK | Current LTS | Yes |
| Java IDE | IntelliJ IDEA / VS Code | Yes |
| Gradle | Current | Yes |
| Maven | Current | Alternative |
| Git client | Current | Yes |
| Docker | Current | Yes |
| Spring Boot | Current supported line | Yes |

### Spring Boot Starter Dependencies

For Spring Boot 4. On Boot 3 the web and resource-server starters are `spring-boot-starter-web` and `spring-boot-starter-oauth2-resource-server`, and tracing takes `io.micrometer:micrometer-tracing-bridge-otel` with `io.opentelemetry:opentelemetry-exporter-otlp`.

```groovy
dependencies {
    // Web
    implementation 'org.springframework.boot:spring-boot-starter-webmvc'

    // Data
    implementation 'org.springframework.boot:spring-boot-starter-data-jpa'

    // Security
    implementation 'org.springframework.boot:spring-boot-starter-security'
    implementation 'org.springframework.boot:spring-boot-starter-security-oauth2-resource-server'

    // Observability
    implementation 'org.springframework.boot:spring-boot-starter-actuator'
    implementation 'io.micrometer:micrometer-registry-prometheus'

    // Tracing
    implementation 'org.springframework.boot:spring-boot-starter-opentelemetry'
}
```

Spring Boot traces 10% of requests by default. To see every request while testing, set `management.tracing.sampling.probability=1.0`.

---

## Node.js/TypeScript Stack

### Recommended Tools

| Tool | Version | Required |
|------|---------|----------|
| Node.js | Active LTS | Yes |
| pnpm | Current | Yes |
| TypeScript | Current | Yes |
| Docker | Current | Yes |

### Essential Packages

```bash
pnpm add express dotenv winston prom-client
pnpm add @opentelemetry/sdk-node @opentelemetry/exporter-trace-otlp-http
pnpm add -D typescript @types/node @types/express
```

---

## Python Stack

### Recommended Tools

| Tool | Version | Required |
|------|---------|----------|
| Python | Current stable | Yes |
| uv | Current | Yes |
| Docker | Current | Yes |

### Essential Packages

```bash
uv add fastapi uvicorn python-dotenv structlog prometheus-client
```

---

## Container and Orchestration

### Docker Basics

**Dockerfile:** take the runtime's pattern (Node.js with pnpm or Bun, Python, Go) from [the containerize skill's patterns](../../containerize/references/patterns.md), or have the user run `/containerize` to write one for the project.

**Docker Compose** (`compose.yaml`; the top-level `version:` key is obsolete):

```yaml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      - DATABASE_URL=postgresql://user:${DB_PASSWORD}@db:5432/app
      - REDIS_URL=redis://redis:6379
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: app
      POSTGRES_USER: user
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql  # 18+ mounts here, not .../data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U user -d app"]
      interval: 5s

  redis:
    image: redis:8-alpine
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s

volumes:
  postgres_data:
```

### Kubernetes Basics

**Deployment:**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: fifteen-factor-app
spec:
  replicas: 3
  selector:
    matchLabels:
      app: fifteen-factor-app
  template:
    metadata:
      labels:
        app: fifteen-factor-app
    spec:
      containers:
      - name: app
        image: ghcr.io/<owner>/myapp:<commit-sha>  # the tag CI pushed, so each release has its own ID
        ports:
        - containerPort: 3000
        envFrom:
        - configMapRef:
            name: app-config
        - secretRef:
            name: app-secrets
        livenessProbe:
          httpGet:
            path: /health
            port: 3000
          initialDelaySeconds: 10
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /ready
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
```

---

## CI/CD Pipelines

### GitHub Actions Example

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7

      # Reads the pnpm version from packageManager in package.json; without that field, set `version`
      - uses: pnpm/action-setup@v6

      - name: Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: lts/*
          cache: 'pnpm'

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Run tests
        run: pnpm test

      - name: Build
        run: pnpm build

  image:
    needs: build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v7

      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Build and push Docker image
        run: |
          docker build -t ghcr.io/<owner>/myapp:${{ github.sha }} .
          docker push ghcr.io/<owner>/myapp:${{ github.sha }}
```

`<owner>` is the GitHub account or organisation, in lower case.

---

## Observability Configuration

Instrument with OpenTelemetry and export over OTLP, so the backend can change without touching application code.

**Tracing - OpenTelemetry SDK (Node.js) to an OTLP endpoint:**

```javascript
const { NodeSDK } = require('@opentelemetry/sdk-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');

const sdk = new NodeSDK({
  // Sends to OTEL_EXPORTER_OTLP_ENDPOINT; a `url` set here would override it
  traceExporter: new OTLPTraceExporter(),
});

sdk.start();
```

Jaeger v2 takes OTLP directly on 4317 (gRPC) and 4318 (HTTP). OpenTelemetry deprecated its Zipkin exporters in December 2025 in favour of Zipkin's own OTLP ingestion ([zipkin-otel](https://github.com/openzipkin-contrib/zipkin-otel)), so a Zipkin backend takes OTLP too.

**Metrics - Prometheus scrape config:**

```yaml
scrape_configs:
  - job_name: 'app'
    static_configs:
      - targets: ['app:3000']
    metrics_path: '/metrics'
```

---

## Environment Variables Template

Create a `.env.example` file:

```bash
# Application
NODE_ENV=development
PORT=3000
LOG_LEVEL=debug

# Database. compose.yaml sets its own DATABASE_URL and REDIS_URL, and reads only DB_PASSWORD from here;
# the two URLs below are for running the app outside Compose. Use a password that needs no URL escaping
DB_PASSWORD=change-me
DATABASE_URL=postgresql://user:change-me@localhost:5432/app

# Cache
REDIS_URL=redis://localhost:6379

# External Services
API_KEY=your-api-key-here
OAUTH_CLIENT_ID=your-client-id
OAUTH_CLIENT_SECRET=your-client-secret

# Observability
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```
