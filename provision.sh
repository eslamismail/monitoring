#!/bin/bash

# Ensure we are in the project root (optional check)

echo "Starting provisioning..."
echo "You will be prompted for your BECOME (sudo) password."

ansible-playbook -i .ansible/inventory .ansible/playbook.yml --ask-become-pass
