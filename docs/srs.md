# Software Requirements Specification (SRS) - MonitorApp v3.0
**Project:** MonitorApp Ecosystem  
**Author:** Senior Software Architect & Lead Business Analyst  
**Date:** April 13, 2026  
**Status:** Architectural Vision (Draft 3.0)

---

## 1. Introduction

### 1.1 Purpose
The purpose of the MonitorApp v3.0 system is to provide an enterprise-grade, AIOps-enabled infrastructure monitoring and predictive maintenance platform. This document serves as a comprehensive technical and business roadmap for transitioning the current version into a highly scalable, multi-tenant SaaS solution capable of real-time anomaly detection and lifecycle forecasting.

### 1.2 Scope
MonitorApp v3.0 expands beyond simple connectivity to cover:
- **Intelligent Edge Collection**: Decentralized agents with local processing features.
- **Predictive Analytics**: Using Bi-directional LSTM and Autoencoders for hardware longevity and security anomalies.
- **Automated Remediation**: Moving from "Alerting" to "Self-Healing" via script-injection and agent-led fixes.
- **SaaS Foundation**: Multi-tenant isolation at the database and networking layers.

### 1.3 Definitions, Acronyms, and Abbreviations
- **AIOps**: Artificial Intelligence for IT Operations.
- **Bi-LSTM**: Bidirectional Long Short-Term Memory Neural Network.
- **Metric Drift**: Significant change in the baseline distribution of a metric, requiring model retraining.
- **WinRM/SNMP**: Standards-based protocols for remote Windows and Network management.
- **SLO/SLA**: Service Level Objective / Agreement.

---

## 2. Architecture

This section provides a detailed view of the system’s structure, highlighting the components, data flow, and infrastructure designed for high-availability monitoring.

### 2.1 High-Level System Architecture
MonitorApp utilizes a **distributed micro-service architecture** to decouple high-frequency metric ingestion from compute-intensive neural inference.

```mermaid
graph TB
    %% Layer Defines
    subgraph "External Edge (Data Generation)"
        Agent[Node.js Local Agent]
        Device[WinRM/SNMP Targets]
    end

    subgraph "Logic & Orchestration (AdonisJS)"
        API[REST API Gateway]
        WS[Real-time WebSocket Hub]
        Collector[Protocol Ingestion Engine]
        Alerts[AIOps Alert Engine]
    end

    subgraph "Intelligence Hub (Python AI)"
        Inference[FastAPI Prediction Service]
        Models[Neural Store - LSTM/Autoencoder]
    end

    subgraph "Data Backbone (Persistence)"
        MySQL[(Relational State - MySQL)]
        Redis[(Real-time Cache - Redis)]
        TSDB[(Time-Series Store - Timescale)]
    end

    %% Interactions
    Agent -->|TLS / encrypted| API
    Device -->|Bulkhead Polling| Collector
    Collector -->|Batch Sink| TSDB
    Collector -->|Event Trigger| Alerts
    
    API <-->|Lucid ORM| MySQL
    WS <-->|Room Sync| Redis
    
    Inference <-->|gRPC / REST| API
    Inference -->|Window Probe| TSDB
    Inference -->|Load weights| Models
    
    WS -.->|Live Feed| Dashboard[Vue.js Dashboard]
    Alerts -->|Trigger| Notify[Mail / Push / Auto-Fix]

    %% Styling
    style Inference fill:#f96,stroke:#333,stroke-width:2px
    style Collector fill:#69f,stroke:#333,stroke-width:2px
    style TSDB fill:#bbf,stroke:#333,stroke-dasharray: 5 5
```

#### Architectural Layers:

1.  **Perception Layer (Edge)**: Handles raw data acquisition. Supports both "Push" (Agent) and "Pull" (WinRM/SNMP) models.
2.  **Orchestration Layer**: The AdonisJS brain that handles security, session-management, and high-speed data routing.
3.  **Cognitive Layer (AI)**: A dedicated Python microservice that transforms raw metrics into "Neural Guidance" using deep learning.
4.  **Persistence Layer**: A multi-model storage approach for high-speed time-series data and stable relational records.

### 2.2 System Components
- **API Core (AdonisJS 6)**: The centralized orchestration hub. It manages the lifecycle of devices, handles RBAC, and maintains the `WsService` for live telemetry.
- **Intelligence Microservice (Python FastAPI)**: A specialized service running TensorFlow 2.15. It handles all matrix operations and neural network inference, ensuring compute-heavy tasks do not block the main event loop.
- **Multi-Protocol Collector Service**: A resilient ingestion engine implementing **Circuit Breakers** and **Bulkhead Isolation** to handle diverse network latencies (WinRM/SNMP).
- **Vue.js Dashboard**: A reactive single-page application (SPA) that provides visibility into system health, AI insights, and incident management.

### 2.3 AI Prediction Flow (Sequence Diagram)
The following diagram illustrates the multi-stage lifecycle of an AI prediction, from raw data collection to real-time user notification.

```mermaid
sequenceDiagram
    participant D as Monitored Device
    participant B as AdonisJS Backend
    participant P as Python ML Engine
    participant DB as MySQL Database
    participant W as WebSocket / UI

    Note over B, D: Periodic Polling Cycle
    B->>D: Poll Metrics (WinRM/SNMP)
    D-->>B: Raw Metric Data
    B->>DB: Persist Raw Metrics
    
    Note over B, P: AI Analysis Trigger
    B->>P: Request Prediction (DeviceID, Window)
    P->>DB: Fetch Historical Window (Last 32 Steps)
    DB-->>P: Dataset
    P->>P: Neural Inference (LSTM/Autoencoder)
    P-->>B: Prediction Results (Longevity, Anomaly Score)
    
    Note over B, DB: Result Persistence
    B->>DB: Save to prediction_histories
    B->>DB: Update Latest Prediction Cache
    
    Note over B, W: Real-time Dispatch
    B->>W: Emit 'ai_insights.updated'
    W->>W: Update UI Dashboard
```

### 2.4 Infrastructure Setup
The system is designed for **containerized portability** using Docker:
- **Service Orchestration**: Managed via `docker-compose`, isolating the ML Engine on a private bridge network (`172.19.0.0/16`).
- **Resource Constraints**: The ML Engine is strictly limited (e.g., `1536M` RAM) to prevent memory leaks from starving the core backend.
- **Persistent Volumes**: Local storage is used for trained weights (`/app/storage/models`) and application logs to ensure durability across container restarts.
- **CI/CD**: Fully automated pipeline via **Jenkins**, implementing concurrent build locks to maintain environment stability.

### 2.5 Security Considerations
- **Encryption at Rest**: High-sensitivity credentials (WinRM/SNMP community strings) are encrypted using AES-256 before database persistence.
- **Transport Security**: Support for WinRM over HTTPS (Port 5986) and SNMPv3 with AuthPriv (SHA/AES) ensures data integrity in transit.
- **Socket Isolation**: The `WsService` utilizes a strict room-based permission system (`isRoomJoinAllowed`), preventing users from eavesdropping on metrics of devices they do not own.

### 2.6 Data Sovereignty
To meet the requirements of enterprise and government-grade monitoring:
- **Local Processing**: All data remains within the bound of the deployed infrastructure. No external SaaS AI APIs are utilized.
- **Local Persistence**: Metrics and AI models are stored in user-controlled databases and file systems.
- **Data Retention**: Configurable automated cleanup policies (e.g., 30-day metrics purge) ensure the system remains compliant with internal data lifecycle policies.

### 2.7 Scalability and Performance
- **Asynchronous Processing**: All metric collection is non-blocking, allowing the system to scale to hundreds of devices without latency accumulation.
- **Compute Offloading**: The microservice model allows the ML Engine to be horizontally scaled or migrated to GPU-enabled hardware if necessary for large-scale deployments.
- **Bulkhead Pattern**: Separate concurrency pools per protocol ensure a slow WinRM target does not delay time-critical SNMP alerts.

---

## 3. System Features

### 3.1 Autonomous Feature: Peripheral Device Discovery
- **Description**: Automatically discover and tag new devices on the subnet.
- **Actors**: System Scheduler, Admin.
- **Preconditions**: Valid network scan range and credentials.
- **Postconditions**: New devices cataloged in the database.
- **Main Flow**:
    1. System initiates Nmap/SNMP scan on defined CIDR.
    2. Identifies active hosts and probes for WinRM/SNMP responses.
    3. Cross-references with existing assets.
    4. Auto-enrolls new devices into the "Discovery" group.

### 3.2 Predictive Feature: Longevity Forecasting
- **Description**: Predicting "Intelligence Horizon" for hardware failure.
- **Actors**: AI Engine, System.
- **Preconditions**: Minimum 24-72 hours of high-frequency metric data.
- **Main Flow**:
    1. Collector gathers Metrics -> InfluxDB.
    2. Predictor Microservice extracts sliding window samples (32 steps).
    3. Bi-LSTM Attention model calculates `hours_to_failure`.
    4. Frontend displays "Health Gauge" and "Neural Guidance" tips.

---

## 4. External Interface Requirements

### 4.1 User Interfaces (UI/UX)
- **Design System**: Modern "Glassmorphism" dashboard with Dark Mode support.
- **Interactivity**: Dynamic drill-downs from Global Map to Device Processes.
- **Responsiveness**: Mobile-first design for on-the-go incident response.

### 4.2 Software Interfaces (APIs)
- **External REST API**: For integration with third-party Ticket systems (Jira, ServiceNow).
- **Internal gRPC**: High-speed communication between Backend and ML Service.
- **WebSocket Gateway**: Dedicated channel for live metric streaming.

---

## 5. Non-Functional Requirements

### 5.1 Performance (SLOs)
- **Data Ingestion**: Support for 10,000 events/second per node.
- **UI Latency**: First Contentful Paint < 1.0s; Websocket Latency < 100ms.

### 5.2 Security
- **Data at Rest**: AES-256 encryption for all target credentials.
- **Data in Transit**: TLS 1.3 for all internal and external communication.
- **RBAC**: Fine-grained role permissions (Viewer, Editor, Analyst, Admin).

### 5.3 Scalability
- **Horizontal Scale**: Stateless API services capable of running in multiple K8s pods.
- **Data Tiering**: Hot (In-Memory), Warm (InfluxDB), Cold (S3/Object Storage).

---

## 6. Database Design

### 6.1 Logical Schema (ERD Description)
- **`Tenant`**: Root entity for SaaS isolation.
- **`Device`**: Belongs to Tenant. Contains connectivity metadata.
- **`Metric_Series`**: Hyper-table (TimescaleDB/InfluxDB) containing time-indexed performance measurements.
- **`AI_Model_Metadata`**: Stores versioning and weights for device-specific neural networks.
- **`Incident`**: Tracks state of triggered alerts.

---

## 7. Use Case Diagram (Summary)
1. **Device Enrollment**: Admin adds device -> System validates -> Metrics flow.
2. **AI Insight Retrieval**: User views Intelligence Tab -> System calls ML Engine -> Results cached and displayed.
3. **Threshold Alerting**: Metric exceeds limit -> Alert Engine triggers -> User notified via Mail/Socket.

---

## 8. Strategic Architecture & Vision (v3.0)

### 8.1 Modern Tech Stack Recommendation
- **Backend**: **Golang** (for high-concurrency collectors) or **AdonisJS** (for rapid API iteration).
- **Frontend**: **Vue.js 3** + **TailwindCSS** + **Pinia**.
- **Data**: **TimescaleDB** (PostgreSQL-based time-series) or **InfluxDB 3.0**.
- **Real-time**: **Redis Pub/Sub** + **Socket.io**.
- **ML Engine**: **Python (PyTorch)** for training, **Triton Inference Server** for production deployments.

### 8.2 Microservices vs. Monolith
**Recommendation: Hybrid-Microservices**
- We recommend separating the **Data Ingestion (Collectors)** and **AI Engine (Inference)** into independent services. The core API (Auth/CRUD) can remain a structured modular monolith (AdonisJS) to reduce developer overhead.

### 8.3 System Architecture Diagram
```mermaid
graph TD
    subgraph Client_Layer
        Vue[Vue.js 3 Dashboard]
    end

    subgraph API_Gateway
        Adonis[AdonisJS Core API]
    end

    subgraph Service_Mesh
        Collector[gRPC Go Collector]
        MLEngine[Python Inference Engine]
        Alertor[Event-Driven Alert Service]
    end

    subgraph Data_Layer
        Timescale[TimescaleDB - Relational/TS]
        Redis[Redis - Realtime Cache]
        Blob[Object Storage - Logs/Models]
    end

    Vue <-->|Socket.io| Adonis
    Adonis <--> Collector
    Adonis <--> MLEngine
    Collector --> Timescale
    Collector --> Redis
    MLEngine <--> Timescale
    Alertor <--> Redis
```

---

## 9. Risks and Challenges
1. **Resource Exhaustion**: WinRM polling can be heavy on the target CPU. *Mitigation: Jittered polling and circuit breakers.*
2. **Model Drift**: AI accuracy degrades as system hardware ages or software changes. *Mitigation: Automated monthly retraining cycles.*
3. **Connectivity Gaps**: Unstable VPNs/Network paths in Remote Monitoring. *Mitigation: Local buffer storage on Agents.*

---

## 10. Future Enhancements
- **Multi-Cloud Integration**: Native monitoring for AWS/Azure/GCP instances.
- **Mobile App**: Native iOS/Android app for push notifications.
- **Advanced Forensics**: Full packet capture (PCAP) triggered by anomaly detection.
