# ControlLab Studio

A professional, full-stack classical control-system analysis application that runs as:

- a browser application,
- a single-container hosted web application,
- and an installable Windows desktop application.

## Included features

### Analysis and plotting

- Root locus with branch tracking and selected-gain poles
- Bode magnitude and phase diagrams
- Nyquist plot with positive/negative frequency traces and the `-1 + j0` critical point
- Nichols chart
- Pole-zero map
- Step and impulse responses
- Continuous-time and discrete-time transfer functions
- Closed-loop stability classification
- Gain margin, phase margin, and crossover frequencies
- Rise time, settling time, overshoot, peak, and steady-state estimates
- Multi-system overlay comparison

### Design tools

- Real-time loop-gain slider
- Manual PID controller entry
- Numerical PID auto-tuning modes: balanced, fast, and low overshoot
- Interactive draggable pole-zero canvas
- ZPK-to-transfer-function conversion
- Adjustable frequency, time, and root-locus ranges

### Project and reporting tools

- Save and import project JSON
- Download an engineering summary PDF
- Export Plotly graphs from each plot toolbar
- Dark and light themes
- Responsive engineering dashboard
- Online API health status

### Delivery modes

- Vite + React browser interface
- FastAPI numerical engine
- Docker deployment for one-service hosting
- Electron Windows desktop shell
- Embedded Python engine for desktop use
- GitHub Actions workflow that builds a Windows installer online

---

## Project structure

```text
control-lab-studio/
├── backend/                 FastAPI numerical engine
│   ├── app/
│   │   ├── engine.py        Control calculations
│   │   ├── main.py          API routes
│   │   ├── models.py        Request validation
│   │   └── report.py        PDF report generator
│   ├── tests/
│   ├── desktop_entry.py     Embedded desktop server entrypoint
│   └── control_engine.spec  PyInstaller configuration
├── frontend/                React + TypeScript + Plotly interface
├── electron/                Secure Electron desktop wrapper
├── .github/workflows/       Tests and Windows installer build
├── .devcontainer/           GitHub Codespaces environment
├── Dockerfile               Single-service web deployment
└── docker-compose.yml       Local API container
```

---

# Fastest path: build everything online

## 1. Create a GitHub repository

1. Create an empty GitHub repository.
2. Upload every file from this project folder.
3. Commit the files to the `main` branch.

## 2. Develop online in GitHub Codespaces

1. Open the repository on GitHub.
2. Select **Code → Codespaces → Create codespace on main**.
3. The included `.devcontainer/devcontainer.json` installs Python 3.12, Node.js 22, the backend packages, and frontend packages.
4. In the Codespaces terminal, run:

```bash
npm run dev:web
```

5. Open the forwarded port `5173`.

The browser interface runs on port `5173`; the FastAPI engine runs on port `8000`.

## 3. Build the Windows installer online

1. Open your repository's **Actions** tab.
2. Select **Build Windows Installer**.
3. Select **Run workflow**.
4. When it finishes, open the workflow run.
5. Download the `ControlLab-Studio-Windows` artifact.
6. Extract the artifact and run:

```text
ControlLab-Studio-Setup-1.0.0-x64.exe
```

The workflow performs all of these operations on a Windows cloud runner:

- installs Python and Node.js,
- runs backend tests,
- converts the FastAPI engine into `control-engine.exe`,
- builds the React production interface,
- packages the interface and engine with Electron,
- creates a normal NSIS Windows installer.

You can also create a Git tag such as `v1.0.0`; the installer workflow runs automatically for tags beginning with `v`.

---

# Run locally

## Requirements

- Python 3.12 recommended
- Node.js 22 recommended
- Windows is required only when producing the final Windows installer locally

## Install dependencies

From the project root:

```bash
python -m venv .venv
```

Activate the environment on Windows:

```powershell
.venv\Scripts\Activate.ps1
```

Install backend dependencies:

```bash
pip install -r backend/requirements-dev.txt
```

Install desktop and frontend dependencies:

```bash
npm install
npm --prefix frontend install
```

## Run browser version

```bash
npm run dev:web
```

Open `http://localhost:5173`.

## Run Electron development version

```bash
npm run dev
```

This starts the API, Vite interface, and Electron shell together.

## Run tests

```bash
npm run check
```

## Build installer locally on Windows

```powershell
.\scripts\build-installer.ps1
```

The installer is created inside `release/`.

---

# Deploy the complete web app

The root `Dockerfile` builds the React frontend and serves it from the FastAPI application. This means one deployment provides both the UI and the numerical API on the same domain.

## Generic Docker deployment

```bash
docker build -t controllab-studio .
docker run --rm -p 8000:8000 controllab-studio
```

Open `http://localhost:8000`.

## Render deployment

A `render.yaml` file is included.

1. Push the repository to GitHub.
2. In Render, create a new Blueprint or Docker web service from the repository.
3. Use the repository root as the build context.
4. Set the health check path to `/api/v1/health` if it is not detected automatically.
5. Deploy.

Other Docker-capable services can use the same root `Dockerfile`.

---

# Core API

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/v1/health` | Engine health check |
| `POST` | `/api/v1/analyze` | Analyze one system |
| `POST` | `/api/v1/analyze/batch` | Compare up to six systems |
| `POST` | `/api/v1/zpk-to-tf` | Convert zeros, poles, and gain to coefficients |
| `POST` | `/api/v1/pid/tune` | Numerically tune PID parameters |
| `POST` | `/api/v1/report/pdf` | Generate an analysis PDF |

Interactive API documentation is available during development at:

```text
http://localhost:8000/docs
```

---

# Main calculation model

For plant `G(s)`, controller `C(s)`, loop gain `K`, and feedback `H`, the application analyzes:

```text
L(s) = K C(s) G(s)
T(s) = L(s) / (1 + H L(s))
```

The root locus is generated from the roots of:

```text
D(s) + k H N(s) = 0
```

Root ordering uses a minimum-distance assignment between adjacent gain samples, which keeps plotted branches visually continuous.

The PID controller is represented as:

```text
C(s) = Kp + Ki/s + Kd s
```

The automatic tuner uses bounded differential evolution and scores candidate controllers using integrated absolute error, overshoot, settling time, and a controller-effort penalty.

---

# Recommended development roadmap

## Milestone 1 — validate the engineering engine

- Add benchmark cases from a control-systems textbook.
- Compare Bode, root-locus, and margin results against MATLAB or GNU Octave.
- Expand automated tests for unstable, marginal, integrating, and discrete systems.
- Add numerical warnings when a selected range misses a crossover.

## Milestone 2 — improve control design workflow

- Add lead, lag, and lead-lag compensators.
- Add state-space entry and conversion.
- Add Routh-Hurwitz table generation.
- Add closed-loop sensitivity `S`, complementary sensitivity `T`, and control sensitivity `KS`.
- Add reference, disturbance, and sensor-noise response channels.

## Milestone 3 — advanced engineering features

- Add MIMO support where a plot is mathematically appropriate.
- Add model reduction and minimal realization.
- Add delay models and Padé approximation controls.
- Add root-locus design constraints for damping ratio and natural frequency.
- Add Nichols `M` and `N` contours.
- Add Nyquist encirclement counting and explanatory stability diagnostics.

## Milestone 4 — production quality

- Add user accounts only if cloud project synchronization is required.
- Add database-backed project storage.
- Add signed desktop installers and automatic updates.
- Add crash reporting with explicit user consent.
- Add accessibility tests and keyboard navigation.
- Add end-to-end browser and desktop tests.
- Add a privacy policy and software license screen before public distribution.

## Milestone 5 — release

- Create versioned GitHub releases.
- Sign the Windows executable using a code-signing certificate.
- Publish an online user guide and example project library.
- Run engineering validation with multiple control-system instructors or practicing engineers.

---

# Important numerical note

This project is suitable for education, prototyping, and general engineering analysis. Frequency crossover values are estimated from a finite numerical grid. Before using results in safety-critical, medical, automotive, aerospace, industrial protection, or high-power control applications, independently validate the model and calculations with a trusted engineering tool and qualified supervision.
