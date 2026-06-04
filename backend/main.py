# -*- coding: utf-8 -*-
"""
N-BEATS Stock Analyzer — FastAPI Backend
Hybrid Model: Autoencoder + Transformer + N-BEATS

Run:
    uvicorn main:app --reload --host 0.0.0.0 --port 8000
"""

import warnings
warnings.filterwarnings("ignore")

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
import pandas as pd
import numpy as np
import yfinance as yf
import json
from datetime import datetime, timedelta
import traceback

app = FastAPI(title="N-BEATS Stock Analyzer API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Pydantic Models ──────────────────────────────────────────────────────────

class AnalysisParams(BaseModel):
    ticker: str = "AAPL"
    start_date: str = "2020-01-01"
    end_date: str = ""
    horizon: int = 30
    input_size: int = 60
    max_steps: int = 200
    train_ratio: float = 0.80
    stop_loss_type: str = "percent"
    stop_loss_pct: float = 5.0
    trailing_pct: float = 5.0
    atr_multiplier: float = 2.0
    atr_period: int = 14
    entry_price: Optional[float] = None
    show_indicators: bool = True
    indicator_lookback: int = 180
    indicators: Dict[str, bool] = {}
    initial_capital: float = 100000.0
    position_size_pct: float = 10.0


class QuoteRequest(BaseModel):
    ticker: str


# ─── Utility Functions ────────────────────────────────────────────────────────

def compute_rsi(series, period=14):
    delta = series.diff()
    gain = delta.clip(lower=0).rolling(period).mean()
    loss = (-delta.clip(upper=0)).rolling(period).mean()
    rs = gain / (loss + 1e-9)
    return 100 - (100 / (1 + rs))


def compute_atr(high, low, close, period=14):
    tr = pd.concat(
        [high - low,
         (high - close.shift()).abs(),
         (low - close.shift()).abs()],
        axis=1
    ).max(axis=1)
    return tr.rolling(period).mean()


def compute_stop_loss(close_series, high_series, low_series,
                      entry, sl_type, sl_pct, trail_pct, atr_mult, atr_period):
    idx = close_series.index
    if sl_type == "percent":
        return pd.Series(entry * (1 - sl_pct / 100), index=idx)
    elif sl_type == "trailing":
        return close_series.cummax() * (1 - trail_pct / 100)
    elif sl_type == "atr":
        atr = compute_atr(high_series, low_series, close_series, atr_period)
        return entry - atr_mult * atr
    else:
        raise ValueError(f"Unknown STOP_LOSS_TYPE '{sl_type}'.")


def compute_sma(series, period):
    return series.rolling(period).mean()


def compute_macd(series):
    ema12 = series.ewm(span=12, adjust=False).mean()
    ema26 = series.ewm(span=26, adjust=False).mean()
    macd = ema12 - ema26
    signal = macd.ewm(span=9, adjust=False).mean()
    histogram = macd - signal
    return macd, signal, histogram


def detect_patterns(series):
    patterns = []
    s = series.values.flatten()
    n = len(s)
    if n < 5:
        return patterns
    for i in range(2, n - 2):
        l = max(s[i - 2], s[i - 1])
        m = s[i]
        r = max(s[i + 1], s[i + 2])
        if m > l * 1.02 and m > r * 1.02 and abs(l - r) / (m + 1e-9) < 0.03:
            patterns.append({
                "name": "Head & Shoulders",
                "date": str(series.index[i].date()),
                "signal": "Bearish"
            })
    local_mins = [i for i in range(1, n - 1) if s[i] < s[i - 1] and s[i] < s[i + 1]]
    for a, b in zip(local_mins, local_mins[1:]):
        if b - a >= 5 and abs(s[a] - s[b]) / (s[a] + 1e-9) < 0.02:
            patterns.append({
                "name": "Double Bottom",
                "date": str(series.index[b].date()),
                "signal": "Bullish"
            })
    return patterns


def compute_all_indicators(df, hc, lc, vc):
    c = df["Close"]
    h = df[hc]
    l = df[lc]
    v = df[vc] if vc in df.columns else pd.Series(np.nan, index=df.index)
    ind = pd.DataFrame(index=df.index)

    # Moving Averages
    ind["SMA_10"] = compute_sma(c, 10)
    ind["SMA_20"] = compute_sma(c, 20)
    ind["SMA_50"] = compute_sma(c, 50)
    ind["SMA_200"] = compute_sma(c, 200)
    ind["EMA_20"] = c.ewm(span=20, adjust=False).mean()
    ind["EMA_50"] = c.ewm(span=50, adjust=False).mean()

    # Bollinger Bands
    bb_mid = c.rolling(20).mean()
    bb_std = c.rolling(20).std()
    ind["BB_MID"] = bb_mid
    ind["BB_UP"] = bb_mid + 2 * bb_std
    ind["BB_LOW"] = bb_mid - 2 * bb_std

    # VWAP
    if not v.isna().all():
        typical = (h + l + c) / 3
        ind["VWAP"] = (typical * v).cumsum() / (v.cumsum() + 1e-9)
    else:
        ind["VWAP"] = np.nan

    # Ichimoku
    tenkan = (h.rolling(9).max() + l.rolling(9).min()) / 2
    kijun = (h.rolling(26).max() + l.rolling(26).min()) / 2
    ind["ICHI_TENKAN"] = tenkan
    ind["ICHI_KIJUN"] = kijun
    ind["ICHI_SA"] = ((tenkan + kijun) / 2).shift(26)
    ind["ICHI_SB"] = ((h.rolling(52).max() + l.rolling(52).min()) / 2).shift(26)

    # RSI
    ind["RSI"] = compute_rsi(c, 14)

    # MACD
    macd, macd_sig, macd_his = compute_macd(c)
    ind["MACD"] = macd
    ind["MACD_SIG"] = macd_sig
    ind["MACD_HIS"] = macd_his

    # Stochastic
    low14 = l.rolling(14).min()
    high14 = h.rolling(14).max()
    ind["STOCH_K"] = 100 * (c - low14) / (high14 - low14 + 1e-9)
    ind["STOCH_D"] = ind["STOCH_K"].rolling(3).mean()

    # CCI, Williams %R, ROC
    tp = (h + l + c) / 3
    ind["CCI"] = (tp - tp.rolling(20).mean()) / (0.015 * tp.rolling(20).std() + 1e-9)
    ind["WILLIAMS_R"] = -100 * (h.rolling(14).max() - c) / (h.rolling(14).max() - l.rolling(14).min() + 1e-9)
    ind["ROC"] = c.pct_change(10) * 100

    # ATR
    ind["ATR"] = compute_atr(h, l, c, 14)

    # Keltner Channels
    kelt_mid = c.ewm(span=20, adjust=False).mean()
    ind["KELT_MID"] = kelt_mid
    ind["KELT_UP"] = kelt_mid + 2 * ind["ATR"]
    ind["KELT_LOW"] = kelt_mid - 2 * ind["ATR"]

    # Std Dev
    ind["STDDEV"] = c.pct_change().rolling(20).std() * 100

    # OBV, MFI
    direction = np.sign(c.diff()).fillna(0)
    ind["OBV"] = (direction * v).cumsum() if not v.isna().all() else pd.Series(np.nan, index=df.index)

    if not v.isna().all():
        tp2 = (h + l + c) / 3
        rmf = tp2 * v
        pos_mf = rmf.where(tp2 > tp2.shift(1), 0).rolling(14).sum()
        neg_mf = rmf.where(tp2 < tp2.shift(1), 0).rolling(14).sum()
        ind["MFI"] = 100 - 100 / (1 + pos_mf / (neg_mf + 1e-9))
    else:
        ind["MFI"] = np.nan

    # ADX
    plus_dm = (h.diff()).clip(lower=0)
    minus_dm = (-l.diff()).clip(lower=0)
    plus_dm[plus_dm < minus_dm] = 0
    minus_dm[minus_dm < plus_dm] = 0
    atr14 = ind["ATR"]
    plus_di = 100 * plus_dm.rolling(14).mean() / (atr14 + 1e-9)
    minus_di = 100 * minus_dm.rolling(14).mean() / (atr14 + 1e-9)
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di + 1e-9)
    ind["ADX"] = dx.rolling(14).mean()
    ind["PLUS_DI"] = plus_di
    ind["MINUS_DI"] = minus_di

    # Aroon
    ind["AROON_UP"] = h.rolling(26).apply(
        lambda x: ((25 - (len(x) - 1 - np.argmax(x))) / 25) * 100, raw=True)
    ind["AROON_DN"] = l.rolling(26).apply(
        lambda x: ((25 - (len(x) - 1 - np.argmin(x))) / 25) * 100, raw=True)

    return ind


def generate_buy_sell_signals(df, ind):
    """Generate buy/sell signals based on multiple indicators."""
    signals = pd.DataFrame(index=df.index)
    signals["close"] = df["Close"]
    signals["signal"] = 0  # 0=hold, 1=buy, -1=sell

    # RSI signals
    rsi = ind["RSI"]
    signals.loc[rsi < 30, "rsi_signal"] = 1   # oversold = buy
    signals.loc[rsi > 70, "rsi_signal"] = -1  # overbought = sell
    signals["rsi_signal"] = signals.get("rsi_signal", pd.Series(0, index=df.index)).fillna(0)

    # MACD signals
    macd_cross = ind["MACD"] - ind["MACD_SIG"]
    macd_prev = macd_cross.shift(1)
    signals["macd_signal"] = 0
    signals.loc[(macd_cross > 0) & (macd_prev <= 0), "macd_signal"] = 1   # bullish crossover
    signals.loc[(macd_cross < 0) & (macd_prev >= 0), "macd_signal"] = -1  # bearish crossover

    # SMA crossover signals
    sma_fast = ind["SMA_10"]
    sma_slow = ind["SMA_50"]
    sma_cross = sma_fast - sma_slow
    sma_prev = sma_cross.shift(1)
    signals["sma_signal"] = 0
    signals.loc[(sma_cross > 0) & (sma_prev <= 0), "sma_signal"] = 1
    signals.loc[(sma_cross < 0) & (sma_prev >= 0), "sma_signal"] = -1

    # Combined signal (majority vote)
    combined = signals["rsi_signal"] + signals["macd_signal"] + signals["sma_signal"]
    signals["signal"] = 0
    signals.loc[combined >= 2, "signal"] = 1
    signals.loc[combined <= -2, "signal"] = -1

    return signals


def simulate_portfolio(df, signals, initial_capital=100000.0, position_size_pct=10.0):
    """Simulate portfolio performance based on buy/sell signals."""
    capital = initial_capital
    position = 0  # shares held
    portfolio_values = []
    trades = []
    cash = capital

    position_size = capital * (position_size_pct / 100)

    for i, (date, row) in enumerate(df.iterrows()):
        price = float(row["Close"])
        sig = int(signals.loc[date, "signal"]) if date in signals.index else 0

        if sig == 1 and position == 0:  # Buy signal
            shares_to_buy = int(position_size / price)
            if shares_to_buy > 0 and cash >= shares_to_buy * price:
                cost = shares_to_buy * price
                cash -= cost
                position += shares_to_buy
                trades.append({
                    "date": str(date.date()),
                    "type": "BUY",
                    "price": round(price, 2),
                    "shares": shares_to_buy,
                    "value": round(cost, 2),
                    "portfolio_value": round(cash + position * price, 2)
                })

        elif sig == -1 and position > 0:  # Sell signal
            proceeds = position * price
            cash += proceeds
            trades.append({
                "date": str(date.date()),
                "type": "SELL",
                "price": round(price, 2),
                "shares": position,
                "value": round(proceeds, 2),
                "portfolio_value": round(cash, 2)
            })
            position = 0

        portfolio_values.append({
            "date": str(date.date()),
            "value": round(cash + position * price, 2),
            "cash": round(cash, 2),
            "position_value": round(position * price, 2)
        })

    final_value = cash + position * float(df["Close"].iloc[-1])
    total_return = (final_value - initial_capital) / initial_capital * 100
    buy_hold_return = (float(df["Close"].iloc[-1]) - float(df["Close"].iloc[0])) / float(df["Close"].iloc[0]) * 100

    return {
        "portfolio_values": portfolio_values,
        "trades": trades,
        "summary": {
            "initial_capital": round(initial_capital, 2),
            "final_value": round(final_value, 2),
            "total_return_pct": round(total_return, 2),
            "buy_hold_return_pct": round(buy_hold_return, 2),
            "total_trades": len(trades),
            "winning_trades": sum(1 for i in range(1, len(trades), 2)
                                  if i < len(trades) and trades[i]["price"] > trades[i - 1]["price"]),
        }
    }


def series_to_list(series):
    """Convert pandas series to JSON-safe list of {x, y} dicts."""
    result = []
    for date, val in series.items():
        if pd.notna(val):
            result.append({"x": str(date.date()), "y": round(float(val), 4)})
    return result


def df_to_candles(df):
    """Convert OHLCV dataframe to candlestick format."""
    candles = []
    for date, row in df.iterrows():
        candles.append({
            "x": str(date.date()),
            "o": round(float(row.get("Open", row["Close"])), 2),
            "h": round(float(row.get("High", row["Close"])), 2),
            "l": round(float(row.get("Low", row["Close"])), 2),
            "c": round(float(row["Close"]), 2),
            "v": round(float(row.get("Volume", 0)), 0),
        })
    return candles


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {"message": "N-BEATS Stock Analyzer API", "version": "2.0.0", "status": "running"}


@app.get("/health")
def health():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


@app.post("/api/quote")
def get_quote(req: QuoteRequest):
    """Get current stock quote quickly."""
    try:
        ticker = req.ticker.strip().upper()
        data = yf.Ticker(ticker)
        info = data.fast_info
        hist = data.history(period="5d")
        if hist.empty:
            raise HTTPException(status_code=404, detail=f"No data found for {ticker}")
        last_close = float(hist["Close"].iloc[-1])
        prev_close = float(hist["Close"].iloc[-2]) if len(hist) > 1 else last_close
        change = last_close - prev_close
        change_pct = (change / prev_close) * 100
        return {
            "ticker": ticker,
            "price": round(last_close, 2),
            "change": round(change, 2),
            "change_pct": round(change_pct, 2),
            "prev_close": round(prev_close, 2),
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/analyze")
def analyze(params: AnalysisParams):
    """Full N-BEATS analysis with indicators, signals, and portfolio simulation."""
    try:
        import torch
        import torch.nn as nn
        import torch.optim as optim
        from torch.utils.data import DataLoader, TensorDataset
        from sklearn.preprocessing import StandardScaler
        from sklearn.metrics import mean_absolute_error, mean_squared_error

        TICKER = params.ticker.strip().upper()
        START_DATE = params.start_date
        END_DATE = params.end_date or datetime.today().strftime("%Y-%m-%d")
        HORIZON = params.horizon
        INPUT_SIZE = params.input_size
        MAX_STEPS = params.max_steps
        TRAIN_RATIO = params.train_ratio

        log_output = []
        def log(msg, tag="white"):
            log_output.append({"msg": msg, "tag": tag})

        log(f"Downloading {TICKER} from {START_DATE} to {END_DATE}...", "gold")

        raw = yf.download(TICKER, start=START_DATE, end=END_DATE,
                          auto_adjust=True, progress=False)
        if isinstance(raw.columns, pd.MultiIndex):
            raw.columns = raw.columns.get_level_values(0)
        raw.index = pd.to_datetime(raw.index)
        raw = raw.dropna()

        if len(raw) < 60:
            raise HTTPException(status_code=400,
                                detail=f"Insufficient data for {TICKER}. Need at least 60 trading days.")

        log(f"Downloaded {len(raw)} trading days.", "green")

        hc = "High" if "High" in raw.columns else "Close"
        lc = "Low" if "Low" in raw.columns else "Close"
        vc = "Volume" if "Volume" in raw.columns else "Close"

        df = raw.copy()
        df["Returns"] = df["Close"].pct_change()
        df["MA_10"] = df["Close"].rolling(10).mean()
        df["MA_30"] = df["Close"].rolling(30).mean()
        df["Volatility"] = df["Returns"].rolling(10).std()
        df["RSI"] = compute_rsi(df["Close"], 14)
        df["ATR"] = compute_atr(df[hc], df[lc], df["Close"], params.atr_period)
        df = df.dropna()
        close_vals = df["Close"].values.flatten()

        # Indicators
        log("Computing technical indicators...", "grey")
        ind = compute_all_indicators(df, hc, lc, vc)

        # Entry / Stop Loss
        entry_price = params.entry_price or float(df["Close"].iloc[-1])
        stop_series = compute_stop_loss(
            df["Close"], df[hc], df[lc], entry_price,
            params.stop_loss_type, params.stop_loss_pct, params.trailing_pct,
            params.atr_multiplier, params.atr_period
        )
        cur_stop = float(stop_series.iloc[-1])
        stop_dist = (entry_price - cur_stop) / entry_price * 100
        log(f"Entry: ${entry_price:.2f}  |  Stop: ${cur_stop:.2f} ({stop_dist:.2f}% below)", "grey")

        # Buy/Sell Signals
        log("Generating buy/sell signals...", "grey")
        signals = generate_buy_sell_signals(df, ind)

        # Portfolio Simulation
        log("Simulating portfolio...", "grey")
        portfolio = simulate_portfolio(df, signals, params.initial_capital, params.position_size_pct)
        log(f"Portfolio return: {portfolio['summary']['total_return_pct']:.2f}%", "green")

        # Hybrid Model Training
        class HybridModel(nn.Module):
            def __init__(self, input_dim, latent_dim=16):
                super().__init__()
                # Autoencoder to encode individual time steps (1 feature) to latent_dim
                self.encoder = nn.Sequential(
                    nn.Linear(1, 16), nn.ReLU(), nn.Dropout(0.2),
                    nn.Linear(16, latent_dim),
                )
                # Transformer to process the sequence
                encoder_layer = nn.TransformerEncoderLayer(
                    d_model=latent_dim, nhead=4, batch_first=True, dropout=0.2
                )
                self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=2)
                
                # FC uses the last sequence output to predict the next value
                self.fc = nn.Sequential(
                    nn.Linear(latent_dim, 64), nn.ReLU(), nn.Dropout(0.2), nn.Linear(64, 1),
                )

            def forward(self, x):
                # x shape: (batch, seq_len)
                x = x.unsqueeze(-1) # (batch, seq_len, 1)
                enc = self.encoder(x) # (batch, seq_len, latent_dim)
                
                transformer_out = self.transformer(enc) # (batch, seq_len, latent_dim)
                
                # Take the last time step for prediction
                last_step = transformer_out[:, -1, :] # (batch, latent_dim)
                out = self.fc(last_step)
                return out.squeeze(-1)

        hybrid_epochs = min(MAX_STEPS, 150)
        log(f"Training hybrid model ({hybrid_epochs} epochs)...", "gold")

        scaler = StandardScaler()
        data_scaled = scaler.fit_transform(close_vals.reshape(-1, 1))
        seq_len = max(30, min(60, len(close_vals) // 10))

        X_list, y_list = [], []
        for i in range(seq_len, min(seq_len + 150, len(data_scaled) - HORIZON)):
            X_list.append(data_scaled[i - seq_len:i].flatten())
            y_list.append(data_scaled[i, 0])

        hybrid_model = None
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        hybrid_pred = None

        if len(X_list) >= 10:
            X_t = torch.FloatTensor(np.array(X_list))
            y_t = torch.FloatTensor(np.array(y_list))
            dataset = TensorDataset(X_t, y_t)
            loader = DataLoader(dataset, batch_size=min(32, len(X_t)), shuffle=True)

            hybrid_model = HybridModel(input_dim=seq_len).to(device)
            criterion = nn.MSELoss()
            optimizer = optim.AdamW(hybrid_model.parameters(), lr=0.001, weight_decay=1e-4)

            hybrid_model.train()
            for epoch in range(hybrid_epochs):
                for bx, by in loader:
                    bx, by = bx.to(device), by.to(device)
                    optimizer.zero_grad()
                    pred = hybrid_model(bx)
                    loss = criterion(pred, by)
                    loss.backward()
                    torch.nn.utils.clip_grad_norm_(hybrid_model.parameters(), 1.0)
                    optimizer.step()

            log("Hybrid model training complete.", "green")

            hybrid_model.eval()
            last_seq = scaler.transform(close_vals[-seq_len:].reshape(-1, 1)).flatten()
            last_seq_t = torch.FloatTensor(last_seq).to(device).unsqueeze(0)
            with torch.no_grad():
                p = hybrid_model(last_seq_t).cpu().numpy()
            pred_val = float(p[0]) if hasattr(p, '__len__') else float(p)
            pred_unscaled = scaler.inverse_transform([[pred_val]])[0][0]
            hybrid_pred = np.array([pred_unscaled] * HORIZON)

        # N-BEATS Training
        log(f"Training N-BEATS ({MAX_STEPS} steps)...", "gold")
        try:
            from neuralforecast import NeuralForecast
            from neuralforecast.models import NBEATS
            from neuralforecast.losses.pytorch import MAE

            nf_df = pd.DataFrame({
                "unique_id": TICKER,
                "ds": df.index,
                "y": close_vals
            })
            nf_df["ds"] = pd.to_datetime(nf_df["ds"])
            split = int(len(nf_df) * TRAIN_RATIO)
            train_df = nf_df.iloc[:split].reset_index(drop=True)

            model = NBEATS(h=HORIZON, input_size=INPUT_SIZE, max_steps=MAX_STEPS,
                           loss=MAE(), scaler_type="standard")
            nf = NeuralForecast(models=[model], freq="B")
            nf.fit(df=train_df)

            log("Running cross-validation...", "grey")
            cv_df = nf.cross_validation(df=nf_df, n_windows=5, step_size=HORIZON).reset_index(drop=True)
            non_meta = [c for c in cv_df.columns if c not in ("unique_id", "ds", "cutoff", "y")]
            cv_df = cv_df.rename(columns={non_meta[0]: "forecast"})
            mae = mean_absolute_error(cv_df["y"], cv_df["forecast"])
            rmse = np.sqrt(mean_squared_error(cv_df["y"], cv_df["forecast"]))
            mape = (np.abs(cv_df["y"] - cv_df["forecast"]) / (cv_df["y"].abs() + 1e-9)).mean() * 100
            log(f"CV — MAE={mae:.4f}  RMSE={rmse:.4f}  MAPE={mape:.2f}%", "green")

            nf_full = NeuralForecast(models=[model], freq="B")
            nf_full.fit(df=nf_df)
            future_raw = nf_full.predict().reset_index()
            fc_col = [c for c in future_raw.columns if c not in {"unique_id", "ds", "y", "index"}]
            fc_col = fc_col[0] if fc_col else None

            if fc_col:
                nbeats_fc = future_raw[["ds", fc_col]].rename(columns={fc_col: "forecast"})
                if hybrid_pred is not None:
                    combined = nbeats_fc["forecast"].values * 0.5 + hybrid_pred * 0.5
                    log("Combined N-BEATS + Hybrid forecast (50/50 blend)", "green")
                else:
                    combined = nbeats_fc["forecast"].values
                future = nbeats_fc.copy()
                future["forecast"] = combined
            else:
                last_close = float(df["Close"].iloc[-1])
                future = pd.DataFrame({"ds": future_raw["ds"], "forecast": [last_close] * HORIZON})

            future["ds"] = pd.to_datetime(future["ds"])
            cv_data = [{"x": str(r["ds"].date()), "actual": round(float(r["y"]), 2),
                        "predicted": round(float(r["forecast"]), 2)} for _, r in cv_df.iterrows()]
            forecast_data = [{"x": str(r["ds"].date()), "y": round(float(r["forecast"]), 2)}
                             for _, r in future.iterrows()]
            metrics = {"mae": round(mae, 4), "rmse": round(rmse, 4), "mape": round(mape, 2)}

        except ImportError:
            log("neuralforecast not installed — using hybrid model only", "grey")
            if hybrid_pred is not None:
                last_date = df.index[-1]
                future_dates = pd.bdate_range(start=last_date + timedelta(days=1), periods=HORIZON)
                forecast_data = [{"x": str(d.date()), "y": round(float(v), 2)}
                                 for d, v in zip(future_dates, hybrid_pred)]
            else:
                forecast_data = []
            cv_data = []
            metrics = {"mae": None, "rmse": None, "mape": None}

        # Signal & Pattern analysis
        last_price = float(df["Close"].iloc[-1])
        forecast_end = float(forecast_data[-1]["y"]) if forecast_data else last_price
        pct = (forecast_end - last_price) / last_price * 100
        signal_label = "BUY" if pct > 1 else ("SELL" if pct < -1 else "HOLD")
        sig_tag = "green" if signal_label == "BUY" else ("red" if signal_label == "SELL" else "gold")

        log(f"Last close: ${last_price:.2f}  |  {HORIZON}d forecast: ${forecast_end:.2f} ({pct:+.2f}%)", "white")
        log(f"Signal: {signal_label}", sig_tag)

        patterns = detect_patterns(df["Close"].iloc[-120:])
        for p in patterns:
            log(f"Pattern: {p['name']} ({p['date']}) → {p['signal']}",
                "green" if p["signal"] == "Bullish" else "red")

        # Indicator snapshot
        snap = {
            "RSI": float(ind["RSI"].iloc[-1]),
            "MACD": float(ind["MACD"].iloc[-1]),
            "SMA_10": float(ind["SMA_10"].iloc[-1]),
            "SMA_50": float(ind["SMA_50"].iloc[-1]),
            "ATR": float(ind["ATR"].iloc[-1]),
            "ADX": float(ind["ADX"].iloc[-1]),
            "Stoch_K": float(ind["STOCH_K"].iloc[-1]),
            "CCI": float(ind["CCI"].iloc[-1]),
        }
        log("Indicator snapshot computed.", "gold")

        # Chart data — last N days
        N = params.indicator_lookback
        idx_slice = df.index[-N:]
        candle_data = df_to_candles(df.tail(N))
        stop_data = series_to_list(stop_series.iloc[-N:])

        # Build signal markers
        sig_df = signals.iloc[-N:]
        buy_markers = [{"x": str(d.date()), "y": round(float(df.loc[d, "Close"]), 2)}
                       for d in sig_df.index if sig_df.loc[d, "signal"] == 1 and d in df.index]
        sell_markers = [{"x": str(d.date()), "y": round(float(df.loc[d, "Close"]), 2)}
                        for d in sig_df.index if sig_df.loc[d, "signal"] == -1 and d in df.index]

        indicator_data = {
            "sma_10": series_to_list(ind["SMA_10"].iloc[-N:]),
            "sma_20": series_to_list(ind["SMA_20"].iloc[-N:]),
            "sma_50": series_to_list(ind["SMA_50"].iloc[-N:]),
            "ema_20": series_to_list(ind["EMA_20"].iloc[-N:]),
            "ema_50": series_to_list(ind["EMA_50"].iloc[-N:]),
            "bb_up": series_to_list(ind["BB_UP"].iloc[-N:]),
            "bb_mid": series_to_list(ind["BB_MID"].iloc[-N:]),
            "bb_low": series_to_list(ind["BB_LOW"].iloc[-N:]),
            "rsi": series_to_list(ind["RSI"].iloc[-N:]),
            "macd": series_to_list(ind["MACD"].iloc[-N:]),
            "macd_sig": series_to_list(ind["MACD_SIG"].iloc[-N:]),
            "macd_his": series_to_list(ind["MACD_HIS"].iloc[-N:]),
            "stoch_k": series_to_list(ind["STOCH_K"].iloc[-N:]),
            "stoch_d": series_to_list(ind["STOCH_D"].iloc[-N:]),
            "adx": series_to_list(ind["ADX"].iloc[-N:]),
            "plus_di": series_to_list(ind["PLUS_DI"].iloc[-N:]),
            "minus_di": series_to_list(ind["MINUS_DI"].iloc[-N:]),
            "cci": series_to_list(ind["CCI"].iloc[-N:]),
            "obv": series_to_list(ind["OBV"].iloc[-N:]) if not ind["OBV"].isna().all() else [],
            "atr": series_to_list(ind["ATR"].iloc[-N:]),
        }

        historical_data = series_to_list(df["Close"].tail(180))

        log("═══ Analysis complete ═══", "gold")

        return {
            "success": True,
            "ticker": TICKER,
            "last_price": round(last_price, 2),
            "forecast_end": round(forecast_end, 2),
            "forecast_pct": round(pct, 2),
            "signal": signal_label,
            "entry_price": round(entry_price, 2),
            "stop_loss": round(cur_stop, 2),
            "stop_dist_pct": round(stop_dist, 2),
            "metrics": metrics,
            "patterns": patterns,
            "indicator_snapshot": snap,
            "log": log_output,
            "charts": {
                "candles": candle_data,
                "stop_loss": stop_data,
                "historical": historical_data,
                "forecast": forecast_data,
                "cv": cv_data,
                "buy_signals": buy_markers,
                "sell_signals": sell_markers,
                "indicators": indicator_data,
            },
            "portfolio": portfolio,
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"{type(e).__name__}: {str(e)}\n{traceback.format_exc()}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
