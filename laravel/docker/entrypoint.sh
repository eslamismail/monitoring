#!/bin/sh
set -e

# Clear cache to release any persistent scheduler mutexes
echo "Clearing cache..."
php artisan cache:clear

# Run migrations
echo "Running migrations..."
php artisan migrate --force

# Optimize the application
echo "Optimizing application..."
php artisan optimize:clear

# Execute the CMD
echo "Starting supervisor..."
exec "$@"
