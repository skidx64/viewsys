<h1 align="center">Topos — The Shape of Your System</h1>

<p align="center">
  <strong>Transform your infrastructure-as-code, configuration files, and request-flow routing into interactive, queryable architecture diagrams.</strong>
  <br />
  <em>Coordinates specialist agents to synthesize topology, audit security warnings, and suggest optimizations.</em>
</p>

<p align="center">
  <a href="#-quick-start"><img src="https://img.shields.io/badge/Quick_Start-blue?style=flat-square" alt="Quick Start" /></a>
  <a href="#-features"><img src="https://img.shields.io/badge/Features-interactive-green?style=flat-square" alt="Features" /></a>
  <a href="#-supported-technologies"><img src="https://img.shields.io/badge/Specs-Terraform_|_Kubernetes_|_Compose_|_Airflow-orange?style=flat-square" alt="Tech Specs" /></a>
  <a href="https://github.com/SCA33/topos/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=flat-square" alt="License: MIT" /></a>
</p>

---

**You just inherited a cloud architecture or inherited an existing monorepo. It has dozens of services, data pipelines, and infrastructure layers. Where do you even begin to map out connections and security risks?**

**Topos** scans your codebase folders or configuration files, runs them through parallel specialist parser agents (Terraform, Kubernetes, Airflow, Request Routing, etc.), and builds a clean interactive topology graph. Click nodes to run guided tours of upstream/downstream lineages, run local interactive terminal chat queries about the topology, and apply recommended security patches directly to source code in-place.

> **Topos doesn't just draw blocks — it analyzes relationships, surfaces hidden security gaps, and gives you a single interactive window into your entire system layout.**

---

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎨 Canvas Filter Toggles</h3>
      <p>Toggle and filter between three core layers of your codebase: <b>Infrastructure</b> (Terraform, K8s), <b>Data Pipeline</b> (Airflow, dbt, Spark), and <b>Request Flow</b> (Express, Laravel) using floating UI chips.</p>
    </td>
    <td width="50%" valign="top">
      <h3>💬 Interactive Chat Shell</h3>
      <p>Start a local interactive terminal chat using <code>topos chat</code> to ask questions about your topology, identify resource relationships, and get system summaries offline or via AI.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ Automated In-Place Remediation</h3>
      <p>Run <code>topos fix</code> to automatically scan findings (e.g. database publicly accessible, S3 bucket missing encryption) and apply recommended code fixes directly in-place.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🎥 Highlighted Dark-Theme Export</h3>
      <p>Generate visual dark-mode <code>.gif</code> diagram cards of your architecture with all dependency lines highlighted in vibrant green (<code>#00FF87</code>) for presentations and wiki docs.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🚀 Auto-Open Browser Hooks</h3>
      <p>Executing <code>topos serve</code> or <code>topos generate</code> spins up a local server and hooks directly into your default browser, launching the custom visualizer canvas instantly.</p>
    </td>
    <td width="50%" valign="top">
      <h3>📡 Live Save Synchronizer</h3>
      <p>Topos includes a Server-Sent Events (SSE) watcher that listens to saved changes on files in your workspace, updating the browser visualizer in real-time.</p>
    </td>
  </tr>
</table>

---

## 🛠️ Supported Technologies

* **Infrastructure Layer:** Terraform, Kubernetes manifests, Helm Charts, Docker Compose, AWS CloudFormation, Pulumi, AWS CDK, Ansible.
* **Data Pipeline Layer:** Apache Airflow DAGs, dbt models, Apache Spark jobs, AWS Glue workflows, Apache Flink jobs.
* **Request Flow Layer:** Laravel, ExpressJS, Django, Spring Boot, NestJS, Ruby on Rails routing.

---

## 🚀 Quick Start

Topos is set up as a monorepo workspace supporting both **npm** and **pnpm**.

### 1. Build the Monorepo
Build all shared workspace packages first:
```bash
# Using npm
npm run build

# Using pnpm
pnpm build
```

### 2. Local Visual Dashboard Dev
Start the API backend and the React frontend dashboard locally:

**Using npm:**
```bash
npm run dev:api    # Starts API on port 3001
npm run dev:web    # Starts React on port 3000
```

**Using pnpm:**
```bash
pnpm --filter @topos/api dev    # Starts API on port 3001
pnpm --filter @topos/web dev    # Starts React on port 3000
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Install CLI tool globally
Link the CLI workspace globally to run `topos` directly from the terminal:
```bash
# Using npm
npm link --workspace=packages/cli

# Using pnpm
pnpm link --global packages/cli
```

---

## 💻 CLI Subcommands

* **`topos generate [path]`**: Scans target path, writes `diagram.json` to output folder, and automatically launches the visualizer in the default browser.
* **`topos serve [path]`**: Launches local API server and serves dashboard, watching workspace files for live updates.
* **`topos chat [path]`**: Connect to interactive developer agent shell (with offline query support) to ask questions about your system layout.
* **`topos fix [path]`**: Scans security warnings and applies code patches in-place.
* **`topos analyze [path]`**: Evaluates configurations and prints a summarized text report directly to the terminal.
