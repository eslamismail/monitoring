#!/bin/bash

echo "--- Nginx Error Log (Last 20 lines) ---"
sudo tail -n 20 /var/log/nginx/error.log

echo -e "\n--- Active Config ---"
cat /etc/nginx/sites-enabled/laravel

echo -e "\n--- File Check ---"
ls -la /mnt/c/inetpub/Monitoring/public/test.html

echo -e "\n--- Nginx Process ---"
ps aux | grep nginx

echo -e "\n--- Directory Permissions ---"
namei -l /mnt/c/inetpub/Monitoring/public/test.html

echo -e "\n--- PHP-FPM Status ---"
service php8.3-fpm status
ps aux | grep php-fpm
netstat -tulpn | grep 9000

echo -e "\n--- PHP-FPM Config Check ---"
grep -r "listen =" /etc/php/8.3/fpm/pool.d/www.conf

echo -e "\n--- PHP-FPM Log ---"
sudo tail -n 20 /var/log/php8.3-fpm.log
