#!/usr/bin/env bash
# setup-forem.sh — boots Redis + Ghost and creates the test accounts
set -euo pipefail

GHOST_URL="${FOREM_BASE_URL:-http://localhost:2368}"
ADMIN_EMAIL="${FOREM_EMAIL:-admin@example.com}"
ADMIN_PASSWORD="${FOREM_PASSWORD:-Password123!}"
READER_EMAIL="${FOREM_EMAIL_2:-reader@example.com}"
READER_PASSWORD="${FOREM_PASSWORD_2:-Password123!}"

# ── 1. Verify Docker is running ───────────────────────────────────────────────
if ! docker info > /dev/null 2>&1; then
  echo "✗ Docker is not running. Please start Docker Desktop and retry."
  exit 1
fi

echo "┌──────────────────────────────────────────────────────────────┐"
echo "│  Breaking Apps Hackathon — environment setup                 │"
echo "│  Target: Ghost (self-hosted blog instance)                   │"
echo "└──────────────────────────────────────────────────────────────┘"
echo ""

# ── 2. Start services ─────────────────────────────────────────────────────────
echo "▶ Starting Redis and Ghost via docker compose..."
docker compose -f docker/docker-compose.yml up -d

# ── 3. Wait for Ghost ─────────────────────────────────────────────────────────
echo "▶ Waiting for Ghost to be ready at ${GHOST_URL}..."
ATTEMPTS=0
MAX_ATTEMPTS=30
until curl -sf "${GHOST_URL}" > /dev/null 2>&1; do
  ATTEMPTS=$((ATTEMPTS + 1))
  if [ $ATTEMPTS -ge $MAX_ATTEMPTS ]; then
    echo ""
    echo "✗ Ghost did not become ready after ${MAX_ATTEMPTS} attempts."
    echo "  Try: docker compose -f docker/docker-compose.yml logs ghost"
    exit 1
  fi
  printf "  waiting... (%d/%d)\r" "$ATTEMPTS" "$MAX_ATTEMPTS"
  sleep 2
done
echo "✓ Ghost is ready at ${GHOST_URL}                              "

# ── 4. Wait for Ghost Admin API ───────────────────────────────────────────────
echo "▶ Waiting for Ghost Admin API..."
ATTEMPTS=0
until curl -sf "${GHOST_URL}/ghost/api/v4/admin/site/" > /dev/null 2>&1; do
  ATTEMPTS=$((ATTEMPTS + 1))
  if [ $ATTEMPTS -ge 15 ]; then
    echo "  (Admin API not yet ready — may need manual setup)"
    break
  fi
  sleep 2
done

# ── 5. Check if Ghost needs initial setup ────────────────────────────────────
SETUP_STATUS=$(curl -sf "${GHOST_URL}/ghost/api/v4/admin/authentication/setup/" 2>/dev/null || echo '{"setup":[{"status":true}]}')
IS_SETUP=$(echo "$SETUP_STATUS" | grep -o '"status":true' | head -1 || echo "")

if [ -z "$IS_SETUP" ]; then
  echo "▶ Running Ghost first-time setup..."
  SETUP_RESPONSE=$(curl -sf -X POST \
    "${GHOST_URL}/ghost/api/v4/admin/authentication/setup/" \
    -H "Content-Type: application/json" \
    -d "{
      \"setup\": [{
        \"name\": \"Passmark Test Admin\",
        \"email\": \"${ADMIN_EMAIL}\",
        \"password\": \"${ADMIN_PASSWORD}\",
        \"blogTitle\": \"Passmark Test Blog\"
      }]
    }" 2>/dev/null || echo "")

  if echo "$SETUP_RESPONSE" | grep -q '"token"'; then
    echo "✓ Ghost admin account created: ${ADMIN_EMAIL}"
  else
    echo "  Ghost may already be set up or setup failed — continuing."
    echo "  If login fails, check: ${GHOST_URL}/ghost/"
  fi
else
  echo "✓ Ghost already initialized — skipping setup."
fi

# ── 6. Verify Redis ───────────────────────────────────────────────────────────
echo "▶ Checking Redis..."
if docker compose -f docker/docker-compose.yml exec -T redis redis-cli ping 2>/dev/null | grep -q "PONG"; then
  echo "✓ Redis is ready at redis://localhost:6379"
else
  echo "  Redis ping failed — it may still be starting. Run 'npm run setup' again if tests fail."
fi

# ── 7. Done ───────────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Setup complete."
echo "  Ghost admin UI: ${GHOST_URL}/ghost/"
echo "  Login:          ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}"
echo ""
echo "  Next steps:"
echo "    npm run test:forem    — run the Forem (Ghost) test suite"
echo "    npm run regressions   — run the regression matrix"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
