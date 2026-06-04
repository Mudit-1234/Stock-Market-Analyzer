# N-BEATS Stock Analyzer v2.0
**Neural Basis Expansion Analysis · Hybrid AI Forecasting · React UI**

## Project Structure

```
stock_analyzer/
├── backend/
│   ├── main.py            ← FastAPI backend (all ML + analysis logic)
│   └── requirements.txt   ← Python dependencies
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx
│       └── App.jsx        ← Full React UI
└── README.md
```

## Features

| Feature | Description |
|---|---|
| 📈 **N-BEATS Forecasting** | Neural basis expansion for interpretable time series forecasting |
| 🔀 **Hybrid Model**  | Autoencoder + Transformer encoder blended 50/50 with N-BEATS
| 📊 **SMA/EMA** | SMA 10/20/50/200, EMA 20/50 with crossover signals |
| ⚡ **RSI** | Relative Strength Index with overbought/oversold levels |
| 📉 **MACD** | Moving Average Convergence Divergence with histogram |
| 🎯 **Buy/Sell Signals** | Multi-indicator voting system (RSI + MACD + SMA crossover) |
| 💼 **Portfolio Simulation** | Backtests signals with real capital simulation + trade history |
| 🛡️ **Stop Loss** | Fixed %, Trailing %, or ATR-based stop loss |
| 🕯️ **Candlestick Charts** | Interactive OHLCV charts with signal markers |
| 🔍 **Pattern Detection** | Head & Shoulders, Double Bottom detection |

## Setup & Run

### 1. Backend (Python/FastAPI)

```bash
cd stock_analyzer/backend

# Create virtual environment
python3 -m venv venv
source venv/bin/activate        # macOS/Linux
# venv\Scripts\activate         # Windows

# Install dependencies
pip install -r requirements.txt

# Start backend
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Backend will be available at: http://localhost:8000

API docs (Swagger): http://localhost:8000/docs

### 2. Frontend (React/Vite)

In a new terminal:

```bash
cd stock_analyzer/frontend

# Install Node.js dependencies
npm install

# Start dev server
npm run dev
```

Frontend will be available at: http://localhost:3000

### 3. Build for Production

```bash
# Frontend
cd frontend
npm run build
# Output in frontend/dist/

# Backend can be served with:
uvicorn main:app --host 0.0.0.0 --port 8000 --workers 4
```

## Requirements

- **Python** 3.10+
- **Node.js** 18+
- **npm** 9+

## Usage

1. Open http://localhost:3000
2. **Parameters Tab**: Configure ticker, dates, model params, stop loss, portfolio
3. Click **RUN ANALYSIS** (takes 1–3 min depending on max_steps)
4. **Results Tab**: View charts across 5 sub-tabs:
   - **Price & Signals** — Candlestick with buy/sell markers + stop loss
   - **Forecast** — N-BEATS + Hybrid forecast with CV validation
   - **RSI / MACD** — Momentum indicators
   - **ADX / OBV** — Trend strength and volume
   - **Portfolio** — Simulated equity curve
   - **Trades** — Full trade history table
   - **Log** — Step-by-step analysis log

## Color Scheme

| Color | Meaning |
|---|---|
| 🟡 Gold `#c9a84c` | Primary UI, bullish candles, positive |
| 🟢 Green `#22c55e` | Buy signals, profits, oversold |
| 🔴 Red `#ef4444` | Sell signals, losses, overbought |
| ⚫ Black/Dark | Background and panels |

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Health check |
| GET | `/health` | API status |
| POST | `/api/quote` | Get live stock quote |
| POST | `/api/analyze` | Full N-BEATS analysis |
| GET | `/docs` | Swagger API documentation |
