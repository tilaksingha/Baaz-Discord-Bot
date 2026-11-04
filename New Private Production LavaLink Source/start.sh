#!/usr/bin/env bash
#
# start.sh — Startup helper for BAAZ Private Production Lavalink v4
#
# Usage (Pterodactyl): set this as the container startup command, or call it
#   from the panel's "Startup" field. Example startup command:
#     bash start.sh
#
# Required environment variables (set in Pterodactyl → Variables):
#   LAVALINK_PASSWORD   Strong authentication password for the Lavalink node.
#
# Optional environment variables:
#   LAVALINK_PORT       Listen port (default: 2333)
#   LAVALINK_BIND_ADDRESS  Bind address (default: 0.0.0.0)
#   LAVALINK_CORS_ORIGIN   Allowed CORS origin (default: *)
#   LAVALINK_LOG_PATH    Log file path (default: ./logs/lavalink.log)
#   JAVA_OPTS           Additional JVM flags (see defaults below)
#   SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET  (optional, for LavaSrc Spotify)
#

set -euo pipefail

JAR_FILE="Lavalink.jar"

# --- 1. Validate required secrets -------------------------------------------
if [ -z "${LAVALINK_PASSWORD:-}" ] || [ "${LAVALINK_PASSWORD}" = "CHANGE_ME" ]; then
  echo "[FATAL] LAVALINK_PASSWORD environment variable is not set or is the placeholder." >&2
  echo "        Generate a strong password and set LAVALINK_PASSWORD in Pterodactyl Variables." >&2
  exit 1
fi

# --- 2. Validate JAR presence -----------------------------------------------
if [ ! -f "${JAR_FILE}" ]; then
  echo "[FATAL] ${JAR_FILE} not found in $(pwd)." >&2
  echo "        Download the official Lavalink v4 JAR from:" >&2
  echo "          https://github.com/lavalink-devs/Lavalink/releases" >&2
  echo "        and place it here as ${JAR_FILE}" >&2
  exit 1
fi

# --- 3. Validate Java runtime ------------------------------------------------
JAVA_FULL_VERSION=$(java -version 2>&1 | head -n 1 | sed 's/.*version "\(.*\)".*/\1/')
JAVA_MAJOR=$(echo "${JAVA_FULL_VERSION}" | cut -d'.' -f1)
# Handle version strings like "17.0.5" or "21.0.2"
if [ "${JAVA_MAJOR}" -lt 17 ] 2>/dev/null; then
  echo "[FATAL] Java 17 or higher is required for Lavalink v4. Found Java ${JAVA_FULL_VERSION}." >&2
  exit 1
fi
echo "[INFO] Java runtime: ${JAVA_FULL_VERSION} (>= 17 OK)"

# --- 4. JVM memory settings --------------------------------------------------
# Heap is bounded so Lavalink cannot consume the entire container allocation.
# Rule of thumb: set -Xmx to ~70-75% of the container's memory limit, leaving
# headroom for JVM off-heap, metaspace, threads, and the container runtime.
#   Container   Suggested -Xmx   JAVA_OPTS example
#   512 MB      384m             JAVA_OPTS="-Xms128m -Xmx384m -XX:+UseG1GC"
#   1 GB        768m             JAVA_OPTS="-Xms256m -Xmx768m -XX:+UseG1GC"
#   2 GB        1536m            JAVA_OPTS="-Xms512m -Xmx1536m -XX:+UseG1GC"
# Override by setting JAVA_OPTS in Pterodactyl Variables.
DEFAULT_JAVA_OPTS="-Xms256m -Xmx768m -XX:+UseG1GC -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=./heapdump.hprof"
JAVA_OPTS="${JAVA_OPTS:-${DEFAULT_JAVA_OPTS}}"

echo "[INFO] Starting Lavalink v4 on ${LAVALINK_BIND_ADDRESS:-0.0.0.0}:${LAVALINK_PORT:-2333}"
echo "[INFO] JVM opts: ${JAVA_OPTS}"

# --- 5. Launch ---------------------------------------------------------------
exec java ${JAVA_OPTS} -jar "${JAR_FILE}"
