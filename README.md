# Enterprise Monitoring System with AI Forecasting

[![AdonisJS](https://img.shields.io/badge/AdonisJS-6.x-blueviolet?style=flat-square&logo=adonisjs)](https://adonisjs.com/)
[![Vue.js](https://img.shields.io/badge/Vue.js-3.x-4FC08D?style=flat-square&logo=vue.js)](https://vuejs.org/)
[![TensorFlow.js](https://img.shields.io/badge/ML-TensorFlow.js-FF6F00?style=flat-square&logo=tensorflow)](https://js.tensorflow.org/)
[![ONNX Runtime](https://img.shields.io/badge/ML-ONNX_Runtime-005EB8?style=flat-square)](https://onnxruntime.ai/)
[![License](https://img.shields.io/badge/license-UNLICENSED-red?style=flat-square)](LICENSE)

A high-performance, enterprise-grade monitoring solution featuring real-time data collection across multiple protocols and advanced AI-driven predictive analytics.

---

## 🚀 Key Features

- **Hybrid Reliability Forecasting**: Combines **TensorFlow.js** DNNs with high-performance **ONNX Runtime** for real-time "Hours to Failure" predictions.
- **Non-Blocking AI Training**: High-resolution training is isolated in dedicated **Node.js Worker Threads**, ensuring dashboard stability.
- **Explainable AI (XAI)**: Detailed feature importance analysis across **24 core metrics** (CPU, Memory, Disk, Network, etc.) to reveal precise anomaly drivers.
- **AI Anomaly Attribution**: A dedicated widget identifies the specific system feature (e.g., Memory Leak) contributing most to a detected risk.
- **Forensic Data Analysis**: High-resolution incident diagnostics featuring a **Process Consumption Matrix** and a deep **JSON Preview** for root cause isolation.
- **Intelligent Capacity Planning**: Forecasts user capacity 24 hours ahead using a dual-constraint model (CPU Cores + RAM availability).
- **Proactive Trend Detection**: Micro-scale anomaly detection with support for **Decimal Training Intervals** (e.g., 1.5 hours) for granular control.

### 🔌 Multi-Protocol Monitoring

- **SNMP v2c/v3**: Native support for network devices and legacy servers.
- **WinRM**: Remote management for Windows-based infrastructure.
- **Lightweight Agent**: A custom Node.js service for high-resolution local metric collection.

### ⚡ Real-Time Dashboard

- **Live Updates**: Full-duplex communication via **Socket.io**.
- **Interactive Visuals**: Dynamic charts powered by **Chart.js** and **Vuetify**.
- **Incident Management**: Integrated alerting engine and incident tracking system.

---

## 🏗️ Project Structure

The project is organized as a monorepo-style architecture:

| Component                                              | Technology                 | Description                                            |
| :----------------------------------------------------- | :------------------------- | :----------------------------------------------------- |
| [`monitoring-adonis`](./monitoring-adonis)             | AdonisJS 6, Lucid, MySQL   | Core API, Multi-threaded ML Training, and Metadata.    |
| [`monitoring-vue`](./monitoring-vue)                   | Vue 3, Pinia, Vuetify 3    | Modern, responsive frontend dashboard.                 |
| [`monitoring-node-service`](./monitoring-node-service) | Node.js, SystemInformation | Remote agent for granular OS-level monitoring.         |
| [`stress-test`](./stress-test)                         | JavaScript                 | Simulation scripts for load testing and ML validation. |

---

## 🛠️ Quick Start

### Prerequisites

- Node.js >= 22.x (LTS recommended)
- RAM >= 8GB (required for ML training)
- MySQL 8.x
- npm or yarn

### 1. Backend Setup

```bash
cd monitoring-adonis
cp .env.example .env # Configure your DB and credentials
npm install
node ace migration:run
npm run dev
```

### 2. Frontend Setup

```bash
cd monitoring-vue
npm install
npm run dev
```

### 3. Agent Setup (Optional)

```bash
cd monitoring-node-service
npm install
npm start
```

---

## 📊 Monitoring Capabilities

The system collects and analyzes:

- **CPU**: Load percentages, core counts, and rolling averages.
- **Memory**: Total, used, and swap metrics.
- **Disk**: Partition usage and storage trends.
- **Processes**: Active process counts and top resource consumers.
- **Network**: SNMP-specific interface statistics.

---

## 🛡️ License

This project is currently **UNLICENSED**. All rights reserved.
