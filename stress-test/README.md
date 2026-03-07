# Stress Test Simulation

Utility to simulate 500 concurrent users accessing `localhost:3000` for 15 minutes.

## Prerequisites

- Node.js installed.
- The target monitoring server running at `http://localhost:3000`.

## Installation

```bash
cd stress-test
npm install
```

## Running the Stress Test

To run the default test (500 connections, 15 minutes, http://localhost:3000):

```bash
npm start
```

### Configuration Overrides

You can override the target URL and auth token via environment variables:

```bash
$env:TARGET_URL="http://your-server-ip:3000"; $env:AUTH_TOKEN="your-token"; npm start
```

Default values are `http://localhost:3000` and `secure-token`.

```bash
node stress_test.js
```
