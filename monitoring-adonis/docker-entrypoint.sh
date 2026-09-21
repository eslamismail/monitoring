#!/bin/sh
set -e

# Run database migrations if configured
if [ "$RUN_MIGRATIONS" = "true" ]; then
  echo "Running database migrations..."
  if [ -f "build/ace.js" ]; then
    node build/ace.js migration:run --force || echo "Warning: Migration failed or database not ready."
  elif [ -f "ace.js" ]; then
    node ace.js migration:run --force || echo "Warning: Migration failed or database not ready."
  else
    node ace migration:run --force || echo "Warning: Migration failed or database not ready."
  fi
fi

exec "$@"
