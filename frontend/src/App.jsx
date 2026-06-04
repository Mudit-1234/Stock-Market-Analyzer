import { useState, useEffect, useCallback, useRef } from "react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine, ComposedChart, Scatter
} from "recharts";

// ─── Constants ────────────────────────────────────────────────────────────────
const API = "http://localhost:8000";
const GOLD = "#c9a84c";
const GOLD_L = "#e8c96a";
const GREEN = "#22c55e";
const RED = "#ef4444";
const BG = "#0a0a0a";
const PANEL = "#141414";
const CARD = "#1c1c1c";
const BORDER = "#2a2a2a";
const GREY = "#aaaaaa";

const DEFAULT_INDICATORS = {
  EMA_20: true, EMA_50: true, BBANDS: true, VWAP: false, ICHIMOKU: false,
  RSI: true, MACD: true, STOCH: false, CCI: false, WILLIAMS_R: false,
  ROC: false, ATR_PLOT: false, KELTNER: false, STDDEV: false,
  OBV: false, MFI: false, VFORCE: false, ADX: true, AROON: false, PSAR: false
};

// ─── Custom Tooltip ───────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: CARD, border: `1px solid ${BORDER}`, borderRadius: 8,
      padding: "10px 14px", fontSize: 12, color: GREY
    }}>
      <p style={{ color: GOLD, marginBottom: 4, fontWeight: 700 }}>{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color || GOLD, margin: "2px 0" }}>
          {p.name}: <span style={{ color: "#fff" }}>{typeof p.value === "number" ? p.value.toFixed(2) : p.value}</span>
        </p>
      ))}
    </div>
  );
};

// ─── Candlestick Chart ────────────────────────────────────────────────────────
const CandlestickChart = ({ data, buySignals = [], sellSignals = [], indicators }) => {
  if (!data?.length) return <EmptyState text="No candlestick data" />;

  const buyDates = new Set(buySignals.map(s => s.x));
  const sellDates = new Set(sellSignals.map(s => s.x));

  const chartData = data.slice(-120).map(d => ({
    ...d,
    isBull: d.c >= d.o,
    body: Math.abs(d.c - d.o),
    bodyLow: Math.min(d.c, d.o),
    wick: d.h - d.l,
    wickStart: d.l,
    signal: buyDates.has(d.x) ? "BUY" : sellDates.has(d.x) ? "SELL" : null,
    sma10: indicators?.sma_10?.find(s => s.x === d.x)?.y,
    sma50: indicators?.sma_50?.find(s => s.x === d.x)?.y,
    ema20: indicators?.ema_20?.find(s => s.x === d.x)?.y,
    bbUp: indicators?.bb_up?.find(s => s.x === d.x)?.y,
    bbLow: indicators?.bb_low?.find(s => s.x === d.x)?.y,
  }));

  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
        <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={Math.floor(chartData.length / 8)} />
        <YAxis tick={{ fill: GREY, fontSize: 10 }} domain={["auto", "auto"]} />
        <Tooltip content={<CustomTooltip />} />
        <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
        {/* Wick (High-Low) */}
        <Bar dataKey="wickStart" stackId="wick" fill="transparent" legendType="none" />
        <Bar dataKey="wick" stackId="wick" name="Wick"
          fill="none"
          shape={(props) => {
            const { x, y, width, height, payload } = props;
            const cx = x + width / 2;
            const color = payload.isBull ? GOLD : RED;
            return <line x1={cx} y1={y} x2={cx} y2={y + height} stroke={color} strokeWidth={1} />;
          }}
        />
        {/* Body */}
        <Bar dataKey="bodyLow" stackId="body" fill="transparent" legendType="none" />
        <Bar dataKey="body" stackId="body" name="OHLC"
          shape={(props) => {
            const { x, y, width, height, payload } = props;
            const color = payload.isBull ? GOLD : RED;
            const dotSize = 6;
            return (
              <g>
                <rect x={x + 1} y={y} width={width - 2} height={Math.max(height, 1)}
                  fill={color} stroke={color} strokeWidth={0.5} fillOpacity={0.85} />
                {payload.signal === "BUY" && (
                  <text x={x + width / 2} y={y + height + 12} textAnchor="middle"
                    fill={GREEN} fontSize={10} fontWeight="bold">▲</text>
                )}
                {payload.signal === "SELL" && (
                  <text x={x + width / 2} y={y - 4} textAnchor="middle"
                    fill={RED} fontSize={10} fontWeight="bold">▼</text>
                )}
              </g>
            );
          }}
        />
        {/* Overlays */}
        <Line type="monotone" dataKey="sma10" name="SMA10" stroke="#60a5fa" dot={false} strokeWidth={1.5} />
        <Line type="monotone" dataKey="sma50" name="SMA50" stroke="#a78bfa" dot={false} strokeWidth={1.5} />
        <Line type="monotone" dataKey="ema20" name="EMA20" stroke={GOLD_L} dot={false} strokeWidth={1.5} strokeDasharray="4 2" />
        <Line type="monotone" dataKey="bbUp" name="BB Upper" stroke="#555" dot={false} strokeWidth={1} />
        <Line type="monotone" dataKey="bbLow" name="BB Lower" stroke="#555" dot={false} strokeWidth={1} />
      </ComposedChart>
    </ResponsiveContainer>
  );
};

// ─── EmptyState ───────────────────────────────────────────────────────────────
const EmptyState = ({ text }) => (
  <div style={{ textAlign: "center", color: GREY, padding: "40px 20px", fontSize: 14 }}>
    {text}
  </div>
);

// ─── Stat Card ────────────────────────────────────────────────────────────────
const StatCard = ({ label, value, sub, color }) => (
  <div style={{
    background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10,
    padding: "16px 20px", flex: 1, minWidth: 140,
  }}>
    <div style={{ color: GREY, fontSize: 11, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>{label}</div>
    <div style={{ color: color || GOLD, fontSize: 22, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>{value}</div>
    {sub && <div style={{ color: GREY, fontSize: 11, marginTop: 4 }}>{sub}</div>}
  </div>
);

// ─── Section Header ───────────────────────────────────────────────────────────
const SectionHeader = ({ children }) => (
  <div style={{
    background: `linear-gradient(90deg, #1c1c1c 0%, #252525 100%)`,
    borderLeft: `4px solid ${GOLD}`, borderRadius: "0 8px 8px 0",
    padding: "10px 16px", margin: "20px 0 12px 0",
  }}>
    <span style={{ color: GOLD, fontWeight: 700, fontSize: 13, letterSpacing: 2, textTransform: "uppercase" }}>{children}</span>
  </div>
);

// ─── Toggle ───────────────────────────────────────────────────────────────────
const Toggle = ({ label, checked, onChange }) => (
  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: GREY, fontSize: 12 }}>
    <div onClick={() => onChange(!checked)} style={{
      width: 36, height: 18, borderRadius: 9, background: checked ? GOLD : BORDER,
      position: "relative", cursor: "pointer", transition: "background 0.2s",
    }}>
      <div style={{
        position: "absolute", top: 2, left: checked ? 18 : 2,
        width: 14, height: 14, borderRadius: "50%", background: "#fff",
        transition: "left 0.2s",
      }} />
    </div>
    {label}
  </label>
);

// ─── Input ────────────────────────────────────────────────────────────────────
const Input = ({ label, value, onChange, type = "text", min, max, step, placeholder }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    <label style={{ color: GREY, fontSize: 11, letterSpacing: 0.5 }}>{label}</label>
    <input
      type={type} value={value} onChange={e => onChange(e.target.value)}
      min={min} max={max} step={step} placeholder={placeholder}
      style={{
        background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 6,
        color: "#f0f0f0", padding: "8px 10px", fontSize: 13, outline: "none",
        fontFamily: "'JetBrains Mono', monospace",
        transition: "border-color 0.2s",
      }}
      onFocus={e => e.target.style.borderColor = GOLD}
      onBlur={e => e.target.style.borderColor = BORDER}
    />
  </div>
);

// ─── Select ───────────────────────────────────────────────────────────────────
const Select = ({ label, value, onChange, options }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
    <label style={{ color: GREY, fontSize: 11, letterSpacing: 0.5 }}>{label}</label>
    <select
      value={value} onChange={e => onChange(e.target.value)}
      style={{
        background: PANEL, border: `1px solid ${BORDER}`, borderRadius: 6,
        color: "#f0f0f0", padding: "8px 10px", fontSize: 13, outline: "none",
        cursor: "pointer",
      }}
    >
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </div>
);

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  // Params
  const [ticker, setTicker] = useState("AAPL");
  const [startDate, setStartDate] = useState("2020-01-01");
  const [endDate, setEndDate] = useState(new Date().toISOString().split("T")[0]);
  const [horizon, setHorizon] = useState(30);
  const [inputSize, setInputSize] = useState(60);
  const [maxSteps, setMaxSteps] = useState(200);
  const [trainRatio, setTrainRatio] = useState(0.80);
  const [slType, setSlType] = useState("percent");
  const [slPct, setSlPct] = useState(5.0);
  const [trailPct, setTrailPct] = useState(5.0);
  const [atrMult, setAtrMult] = useState(2.0);
  const [atrPeriod, setAtrPeriod] = useState(14);
  const [entryPrice, setEntryPrice] = useState("");
  const [showIndicators, setShowIndicators] = useState(true);
  const [indicatorLookback, setIndicatorLookback] = useState(180);
  const [indicators, setIndicators] = useState(DEFAULT_INDICATORS);
  const [initialCapital, setInitialCapital] = useState(100000);
  const [positionSizePct, setPositionSizePct] = useState(10);

  // UI state
  const [activeTab, setActiveTab] = useState("params");
  const [chartTab, setChartTab] = useState("price");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const fetchQuote = useCallback(async () => {
    if (!ticker.trim()) return;
    setQuoteLoading(true);
    try {
      const res = await fetch(`${API}/api/quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: ticker.trim().toUpperCase() }),
      });
      if (res.ok) setQuote(await res.json());
    } catch (_) { }
    setQuoteLoading(false);
  }, [ticker]);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: ticker.trim().toUpperCase(),
          start_date: startDate,
          end_date: endDate,
          horizon: Number(horizon),
          input_size: Number(inputSize),
          max_steps: Number(maxSteps),
          train_ratio: Number(trainRatio),
          stop_loss_type: slType,
          stop_loss_pct: Number(slPct),
          trailing_pct: Number(trailPct),
          atr_multiplier: Number(atrMult),
          atr_period: Number(atrPeriod),
          entry_price: entryPrice ? Number(entryPrice) : null,
          show_indicators: showIndicators,
          indicator_lookback: Number(indicatorLookback),
          indicators,
          initial_capital: Number(initialCapital),
          position_size_pct: Number(positionSizePct),
        }),
      });
      if (!res.ok) {
        const e = await res.json();
        throw new Error(e.detail || "Analysis failed");
      }
      const data = await res.json();
      setResults(data);
      setActiveTab("results");
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  }, [ticker, startDate, endDate, horizon, inputSize, maxSteps, trainRatio,
    slType, slPct, trailPct, atrMult, atrPeriod, entryPrice,
    showIndicators, indicatorLookback, indicators, initialCapital, positionSizePct]);

  const signalColor = results?.signal === "BUY" ? GREEN : results?.signal === "SELL" ? RED : GOLD;

  return (
    <div style={{
      minHeight: "100vh", background: BG, color: "#f0f0f0",
      fontFamily: "'Syne', sans-serif",
    }}>
      {/* Header */}
      <div style={{
        background: `linear-gradient(135deg, ${PANEL} 0%, #1a1505 100%)`,
        borderBottom: `1px solid ${BORDER}`, padding: "20px 32px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div>
          <h1 style={{
            margin: 0, color: GOLD, fontSize: 28, fontWeight: 800, letterSpacing: 2,
            textShadow: `0 0 20px ${GOLD}55`,
          }}>
            ◈ N-BEATS STOCK ANALYZER
          </h1>
          <p style={{ margin: "4px 0 0", color: GREY, fontSize: 12, letterSpacing: 3 }}>
            NEURAL BASIS EXPANSION · HYBRID AI FORECASTING
          </p>
        </div>

        {/* Live Quote Card */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10,
            padding: "8px 16px", minWidth: 200,
          }}>
            {quote ? (
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div>
                  <div style={{ color: GREY, fontSize: 10, letterSpacing: 1 }}>{quote.ticker}</div>
                  <div style={{ color: GOLD, fontSize: 22, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
                    ${quote.price.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div style={{ color: quote.change >= 0 ? GREEN : RED, fontSize: 13, fontWeight: 600 }}>
                    {quote.change >= 0 ? "+" : ""}{quote.change.toFixed(2)}
                  </div>
                  <div style={{ color: quote.change_pct >= 0 ? GREEN : RED, fontSize: 12 }}>
                    {quote.change_pct >= 0 ? "+" : ""}{quote.change_pct.toFixed(2)}%
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ color: GREY, fontSize: 12, textAlign: "center" }}>
                {quoteLoading ? "Fetching..." : "Enter ticker for live quote"}
              </div>
            )}
          </div>
          <button onClick={fetchQuote} disabled={quoteLoading} style={{
            background: `linear-gradient(135deg, ${GOLD} 0%, #8a6f2e 100%)`,
            color: "#000", border: "none", borderRadius: 8, padding: "8px 16px",
            fontWeight: 700, fontSize: 12, cursor: "pointer", letterSpacing: 1,
          }}>
            {quoteLoading ? "..." : "QUOTE"}
          </button>
        </div>
      </div>

      {/* Tab Bar */}
      <div style={{
        display: "flex", background: PANEL,
        borderBottom: `1px solid ${BORDER}`, padding: "0 32px",
      }}>
        {[
          { id: "params", label: "⚙ PARAMETERS" },
          { id: "results", label: "📊 RESULTS", disabled: !results },
        ].map(t => (
          <button key={t.id} onClick={() => !t.disabled && setActiveTab(t.id)}
            disabled={t.disabled}
            style={{
              background: "none", border: "none", borderBottom: activeTab === t.id ? `3px solid ${GOLD}` : "3px solid transparent",
              color: t.disabled ? "#333" : activeTab === t.id ? GOLD : GREY,
              padding: "14px 24px", cursor: t.disabled ? "not-allowed" : "pointer",
              fontSize: 12, fontWeight: 700, letterSpacing: 2, transition: "all 0.2s",
            }}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ padding: "28px 32px", maxWidth: 1600, margin: "0 auto" }}>

        {/* ── PARAMETERS TAB ── */}
        {activeTab === "params" && (
          <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 24 }}>
            {/* Left: Form */}
            <div>
              <SectionHeader>Core Parameters</SectionHeader>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <Input label="TICKER SYMBOL" value={ticker} onChange={setTicker} placeholder="AAPL" />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Input label="START DATE" value={startDate} onChange={setStartDate} type="date" />
                  <Input label="END DATE" value={endDate} onChange={setEndDate} type="date" />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Input label="FORECAST DAYS" value={horizon} onChange={setHorizon} type="number" min={1} />
                  <Input label="LOOKBACK" value={inputSize} onChange={setInputSize} type="number" min={1} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Input label="MAX STEPS" value={maxSteps} onChange={setMaxSteps} type="number" min={1} />
                  <Input label="TRAIN RATIO" value={trainRatio} onChange={setTrainRatio} type="number" min={0.1} max={0.99} step={0.05} />
                </div>
              </div>

              <SectionHeader>Stop Loss Settings</SectionHeader>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <Select label="STOP LOSS TYPE" value={slType} onChange={setSlType} options={[
                  { value: "percent", label: "Fixed %" },
                  { value: "trailing", label: "Trailing %" },
                  { value: "atr", label: "ATR-Based" },
                ]} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <Input label="FIXED %" value={slPct} onChange={setSlPct} type="number" min={0.1} step={0.5} />
                  <Input label="TRAIL %" value={trailPct} onChange={setTrailPct} type="number" min={0.1} step={0.5} />
                  <Input label="ATR MULT" value={atrMult} onChange={setAtrMult} type="number" min={0.5} step={0.5} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Input label="ATR PERIOD" value={atrPeriod} onChange={setAtrPeriod} type="number" min={1} />
                  <Input label="ENTRY PRICE" value={entryPrice} onChange={setEntryPrice} placeholder="Latest close" />
                </div>
              </div>

              <SectionHeader>Portfolio Simulation</SectionHeader>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Input label="INITIAL CAPITAL ($)" value={initialCapital} onChange={setInitialCapital} type="number" min={1000} />
                <Input label="POSITION SIZE %" value={positionSizePct} onChange={setPositionSizePct} type="number" min={1} max={100} />
              </div>

              <SectionHeader>Indicators</SectionHeader>
              <div style={{ marginBottom: 10 }}>
                <Toggle label="Show Indicator Charts" checked={showIndicators} onChange={setShowIndicators} />
              </div>
              <Input label="INDICATOR LOOKBACK (DAYS)" value={indicatorLookback} onChange={setIndicatorLookback} type="number" min={30} />
              <div style={{
                display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12,
              }}>
                {Object.keys(DEFAULT_INDICATORS).map(k => (
                  <Toggle key={k} label={k} checked={indicators[k] || false}
                    onChange={v => setIndicators(prev => ({ ...prev, [k]: v }))} />
                ))}
              </div>
            </div>

            {/* Right: Preview & Run */}
            <div>
              <div style={{
                background: `linear-gradient(135deg, ${CARD} 0%, #1a1505 100%)`,
                border: `2px solid ${GOLD}44`, borderRadius: 16,
                padding: 32, marginBottom: 24, textAlign: "center",
              }}>
                <div style={{ color: GOLD, fontSize: 40, marginBottom: 12 }}>◈</div>
                <h2 style={{ color: GOLD, margin: "0 0 8px", fontSize: 20, letterSpacing: 3 }}>READY TO ANALYZE</h2>
                <p style={{ color: GREY, margin: "0 0 24px", fontSize: 13 }}>
                  Configure parameters and run the N-BEATS hybrid neural network analysis
                </p>
                <div style={{
                  display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12,
                  background: PANEL, borderRadius: 10, padding: "16px 20px", marginBottom: 24,
                  textAlign: "left", fontSize: 12,
                }}>
                  <div><span style={{ color: GREY }}>Ticker: </span><span style={{ color: GOLD }}>{ticker || "—"}</span></div>
                  <div><span style={{ color: GREY }}>Horizon: </span><span style={{ color: GOLD }}>{horizon} days</span></div>
                  <div><span style={{ color: GREY }}>Max Steps: </span><span style={{ color: GOLD }}>{maxSteps}</span></div>
                  <div><span style={{ color: GREY }}>Capital: </span><span style={{ color: GOLD }}>${Number(initialCapital).toLocaleString()}</span></div>
                  <div><span style={{ color: GREY }}>Stop Loss: </span><span style={{ color: GOLD }}>{slType} ({slPct}%)</span></div>
                  <div><span style={{ color: GREY }}>Train Ratio: </span><span style={{ color: GOLD }}>{(trainRatio * 100).toFixed(0)}%</span></div>
                </div>

                <button onClick={runAnalysis} disabled={loading} style={{
                  background: loading ? "#333" : `linear-gradient(135deg, ${GOLD} 0%, #8a6f2e 100%)`,
                  color: loading ? GREY : "#000", border: "none", borderRadius: 10,
                  padding: "16px 48px", fontSize: 16, fontWeight: 800,
                  cursor: loading ? "not-allowed" : "pointer", width: "100%",
                  letterSpacing: 3, transition: "all 0.2s",
                  boxShadow: loading ? "none" : `0 4px 20px ${GOLD}44`,
                }}>
                  {loading ? "⏳ ANALYZING..." : "▶ RUN ANALYSIS"}
                </button>

                {error && (
                  <div style={{
                    marginTop: 16, background: "#1a0505", border: `1px solid ${RED}44`,
                    borderRadius: 8, padding: "12px 16px", color: RED, fontSize: 12, textAlign: "left",
                  }}>
                    <strong>Error:</strong> {error}
                  </div>
                )}
              </div>

              {/* Quick guide */}
              <div style={{
                background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20,
              }}>
                <SectionHeader>How It Works</SectionHeader>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 12 }}>
                  {[
                    { icon: "", title: "N-BEATS Model", desc: "Neural basis expansion for time series forecasting with interpretable trend & seasonality" },
                    { icon: "", title: "Hybrid Fusion", desc: "Transformer Autoencoder blended 50/50 with N-BEATS for improved accuracy" },
                    { icon: "", title: "Technical Indicators", desc: "20+ indicators: SMA, RSI, MACD, Bollinger Bands, ATR, ADX and more" },
                    { icon: "", title: "Portfolio Sim", desc: "Backtests buy/sell signals with capital simulation and trade history" },
                  ].map(item => (
                    <div key={item.title} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                      <span style={{ fontSize: 20 }}>{item.icon}</span>
                      <div>
                        <div style={{ color: GOLD, fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{item.title}</div>
                        <div style={{ color: GREY, fontSize: 11, lineHeight: 1.5 }}>{item.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── RESULTS TAB ── */}
        {activeTab === "results" && results && (
          <div>
            {/* Summary Row */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
              <StatCard label="Last Close" value={`$${results.last_price?.toFixed(2)}`} />
              <StatCard label={`${results.charts?.forecast?.length || horizon}d Forecast`}
                value={`$${results.forecast_end?.toFixed(2)}`}
                sub={`${results.forecast_pct >= 0 ? "+" : ""}${results.forecast_pct?.toFixed(2)}%`}
                color={results.forecast_pct >= 0 ? GREEN : RED} />
              <StatCard label="Signal" value={results.signal}
                color={signalColor} />
              <StatCard label="Entry" value={`$${results.entry_price?.toFixed(2)}`} />
              <StatCard label="Stop Loss" value={`$${results.stop_loss?.toFixed(2)}`}
                sub={`${results.stop_dist_pct?.toFixed(2)}% below`} color={RED} />
              {results.metrics?.mae && (
                <StatCard label="MAPE" value={`${results.metrics.mape?.toFixed(2)}%`}
                  sub={`MAE: ${results.metrics.mae?.toFixed(2)}`} />
              )}
            </div>

            {/* Portfolio Summary */}
            {results.portfolio?.summary && (
              <div style={{
                background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12,
                padding: 20, marginBottom: 24,
                display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16,
              }}>
                <SummaryItem label="Initial Capital" value={`$${results.portfolio.summary.initial_capital?.toLocaleString()}`} />
                <SummaryItem label="Final Value" value={`$${results.portfolio.summary.final_value?.toLocaleString()}`}
                  color={results.portfolio.summary.total_return_pct >= 0 ? GREEN : RED} />
                <SummaryItem label="Strategy Return" value={`${results.portfolio.summary.total_return_pct >= 0 ? "+" : ""}${results.portfolio.summary.total_return_pct?.toFixed(2)}%`}
                  color={results.portfolio.summary.total_return_pct >= 0 ? GREEN : RED} />
                <SummaryItem label="Buy & Hold" value={`${results.portfolio.summary.buy_hold_return_pct >= 0 ? "+" : ""}${results.portfolio.summary.buy_hold_return_pct?.toFixed(2)}%`}
                  color={results.portfolio.summary.buy_hold_return_pct >= 0 ? GREEN : RED} />
                <SummaryItem label="Total Trades" value={results.portfolio.summary.total_trades} />
                <SummaryItem label="Winning Trades" value={results.portfolio.summary.winning_trades} />
              </div>
            )}

            {/* Chart Tab Bar */}
            <div style={{
              display: "flex", gap: 8, flexWrap: "wrap",
              marginBottom: 20, borderBottom: `1px solid ${BORDER}`, paddingBottom: 12,
            }}>
              {[
                { id: "price", label: " Price & Signals" },
                { id: "forecast", label: " Forecast" },
                { id: "momentum", label: " RSI / MACD" },
                { id: "volume", label: " ADX / OBV" },
                { id: "portfolio", label: " Portfolio" },
                { id: "trades", label: " Trades" },
                { id: "log", label: " Log" },
              ].map(t => (
                <button key={t.id} onClick={() => setChartTab(t.id)} style={{
                  background: chartTab === t.id ? GOLD : CARD,
                  color: chartTab === t.id ? "#000" : GREY,
                  border: `1px solid ${chartTab === t.id ? GOLD : BORDER}`,
                  borderRadius: 6, padding: "6px 14px", fontSize: 11,
                  cursor: "pointer", fontWeight: chartTab === t.id ? 700 : 400,
                  letterSpacing: 0.5,
                }}>
                  {t.label}
                </button>
              ))}
            </div>

            {/* ── Price & Signals ── */}
            {chartTab === "price" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <ChartCard title="Price Candlestick + Buy/Sell Signals">
                  <CandlestickChart
                    data={results.charts?.candles}
                    buySignals={results.charts?.buy_signals}
                    sellSignals={results.charts?.sell_signals}
                    indicators={results.charts?.indicators}
                  />
                  <div style={{ display: "flex", gap: 16, justifyContent: "center", marginTop: 8, fontSize: 11 }}>
                    <span style={{ color: GOLD }}>▮ Bullish Candle</span>
                    <span style={{ color: RED }}>▮ Bearish Candle</span>
                    <span style={{ color: GREEN }}>▲ Buy Signal</span>
                    <span style={{ color: RED }}>▼ Sell Signal</span>
                  </div>
                </ChartCard>

                <ChartCard title="Stop Loss Overlay">
                  <ResponsiveContainer width="100%" height={200}>
                    <LineChart data={results.charts?.candles?.slice(-120).map(d => ({
                      x: d.x, price: d.c,
                      stop: results.charts?.stop_loss?.find(s => s.x === d.x)?.y,
                    }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={15} />
                      <YAxis tick={{ fill: GREY, fontSize: 10 }} domain={["auto", "auto"]} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                      <Line type="monotone" dataKey="price" name="Price" stroke={GOLD} dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="stop" name="Stop Loss" stroke={RED} dot={false} strokeWidth={1.5} strokeDasharray="6 3" />
                      <ReferenceLine y={results.entry_price} stroke={GOLD_L} strokeDasharray="4 4" label={{ value: "Entry", fill: GOLD_L, fontSize: 10 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>

                {/* Indicator Snapshot */}
                <ChartCard title="Indicator Snapshot">
                  <div style={{
                    display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12,
                  }}>
                    {results.indicator_snapshot && Object.entries(results.indicator_snapshot).map(([k, v]) => {
                      let color = GOLD;
                      if (k === "RSI") color = v > 70 ? RED : v < 30 ? GREEN : GOLD;
                      if (k === "MACD") color = v > 0 ? GREEN : RED;
                      if (k === "ADX") color = v > 25 ? GREEN : GREY;
                      return <SummaryItem key={k} label={k} value={v?.toFixed(2)} color={color} />;
                    })}
                  </div>
                </ChartCard>

                {/* Patterns */}
                {results.patterns?.length > 0 && (
                  <ChartCard title="Detected Patterns">
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                      {results.patterns.map((p, i) => (
                        <div key={i} style={{
                          background: p.signal === "Bullish" ? "#0a1f0a" : "#1f0a0a",
                          border: `1px solid ${p.signal === "Bullish" ? GREEN : RED}44`,
                          borderRadius: 8, padding: "8px 14px", fontSize: 12,
                        }}>
                          <span style={{ color: GOLD, fontWeight: 700 }}>{p.name}</span>
                          <span style={{ color: GREY }}> · {p.date} · </span>
                          <span style={{ color: p.signal === "Bullish" ? GREEN : RED }}>{p.signal}</span>
                        </div>
                      ))}
                    </div>
                  </ChartCard>
                )}
              </div>
            )}

            {/* ── Forecast ── */}
            {chartTab === "forecast" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <ChartCard title="Historical + Forecast">
                  <ResponsiveContainer width="100%" height={320}>
                    <ComposedChart margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} />
                      <YAxis tick={{ fill: GREY, fontSize: 10 }} domain={["auto", "auto"]} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                      <Area
                        data={results.charts?.historical}
                        type="monotone" dataKey="y" name="Historical"
                        stroke={GOLD} fill={`${GOLD}22`} dot={false} strokeWidth={2}
                      />
                      <Line
                        data={results.charts?.forecast}
                        type="monotone" dataKey="y" name="Forecast"
                        stroke={GREEN} dot={false} strokeWidth={2.5} strokeDasharray="6 3"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </ChartCard>

                {results.charts?.cv?.length > 0 && (
                  <ChartCard title="Cross-Validation: Actual vs Predicted">
                    <ResponsiveContainer width="100%" height={260}>
                      <LineChart data={results.charts.cv.slice(-60)}>
                        <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                        <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={10} />
                        <YAxis tick={{ fill: GREY, fontSize: 10 }} domain={["auto", "auto"]} />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                        <Line type="monotone" dataKey="actual" name="Actual" stroke={GOLD} dot={false} strokeWidth={2} />
                        <Line type="monotone" dataKey="predicted" name="Predicted" stroke={GREEN} dot={false} strokeWidth={1.5} strokeDasharray="4 2" />
                      </LineChart>
                    </ResponsiveContainer>
                  </ChartCard>
                )}
              </div>
            )}

            {/* ── RSI / MACD ── */}
            {chartTab === "momentum" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <ChartCard title="RSI (14)">
                  <ResponsiveContainer width="100%" height={200}>
                    <AreaChart data={results.charts?.indicators?.rsi?.slice(-120)}>
                      <defs>
                        <linearGradient id="rsiGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={GOLD} stopOpacity={0.3} />
                          <stop offset="95%" stopColor={GOLD} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={15} />
                      <YAxis domain={[0, 100]} tick={{ fill: GREY, fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip />} />
                      <ReferenceLine y={70} stroke={RED} strokeDasharray="4 4" label={{ value: "Overbought", fill: RED, fontSize: 9, position: "right" }} />
                      <ReferenceLine y={30} stroke={GREEN} strokeDasharray="4 4" label={{ value: "Oversold", fill: GREEN, fontSize: 9, position: "right" }} />
                      <Area type="monotone" dataKey="y" name="RSI" stroke={GOLD} fill="url(#rsiGrad)" dot={false} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="MACD">
                  <ResponsiveContainer width="100%" height={220}>
                    <ComposedChart margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} />
                      <YAxis tick={{ fill: GREY, fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                      <Bar
                        data={results.charts?.indicators?.macd_his?.slice(-120)}
                        dataKey="y" name="Histogram"
                        fill={GOLD}
                        shape={(props) => {
                          const { x, y, width, height, value } = props;
                          return <rect x={x} y={value >= 0 ? y : y} width={width} height={Math.abs(height)}
                            fill={value >= 0 ? `${GREEN}88` : `${RED}88`} />;
                        }}
                      />
                      <Line data={results.charts?.indicators?.macd?.slice(-120)}
                        type="monotone" dataKey="y" name="MACD" stroke={GOLD} dot={false} strokeWidth={2} />
                      <Line data={results.charts?.indicators?.macd_sig?.slice(-120)}
                        type="monotone" dataKey="y" name="Signal" stroke={RED} dot={false} strokeWidth={1.5} strokeDasharray="4 2" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </ChartCard>

                <ChartCard title="Stochastic Oscillator">
                  <ResponsiveContainer width="100%" height={180}>
                    <LineChart data={results.charts?.indicators?.stoch_k?.slice(-120).map((d, i) => ({
                      x: d.x, k: d.y, d: results.charts?.indicators?.stoch_d?.[i]?.y
                    }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={15} />
                      <YAxis domain={[0, 100]} tick={{ fill: GREY, fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                      <ReferenceLine y={80} stroke={RED} strokeDasharray="3 3" />
                      <ReferenceLine y={20} stroke={GREEN} strokeDasharray="3 3" />
                      <Line type="monotone" dataKey="k" name="%K" stroke={GOLD} dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="d" name="%D" stroke="#60a5fa" dot={false} strokeWidth={1.5} strokeDasharray="4 2" />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
            )}

            {/* ── ADX / OBV ── */}
            {chartTab === "volume" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <ChartCard title="ADX — Trend Strength">
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={results.charts?.indicators?.adx?.slice(-120).map((d, i) => ({
                      x: d.x, adx: d.y,
                      plus_di: results.charts?.indicators?.plus_di?.[i]?.y,
                      minus_di: results.charts?.indicators?.minus_di?.[i]?.y,
                    }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={15} />
                      <YAxis tick={{ fill: GREY, fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                      <ReferenceLine y={25} stroke="#555" strokeDasharray="3 3" label={{ value: "Trend Threshold", fill: GREY, fontSize: 9 }} />
                      <Line type="monotone" dataKey="adx" name="ADX" stroke={GOLD} dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="plus_di" name="+DI" stroke={GREEN} dot={false} strokeWidth={1.5} />
                      <Line type="monotone" dataKey="minus_di" name="-DI" stroke={RED} dot={false} strokeWidth={1.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>

                {results.charts?.indicators?.obv?.length > 0 && (
                  <ChartCard title="On Balance Volume (OBV)">
                    <ResponsiveContainer width="100%" height={180}>
                      <AreaChart data={results.charts?.indicators?.obv?.slice(-120)}>
                        <defs>
                          <linearGradient id="obvGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={GREEN} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={GREEN} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                        <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={15} />
                        <YAxis tick={{ fill: GREY, fontSize: 10 }} />
                        <Tooltip content={<CustomTooltip />} />
                        <Area type="monotone" dataKey="y" name="OBV" stroke={GREEN} fill="url(#obvGrad)" dot={false} strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartCard>
                )}

                <ChartCard title="CCI (Commodity Channel Index)">
                  <ResponsiveContainer width="100%" height={180}>
                    <AreaChart data={results.charts?.indicators?.cci?.slice(-120)}>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="x" tick={{ fill: GREY, fontSize: 10 }} interval={15} />
                      <YAxis tick={{ fill: GREY, fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip />} />
                      <ReferenceLine y={100} stroke={RED} strokeDasharray="3 3" />
                      <ReferenceLine y={-100} stroke={GREEN} strokeDasharray="3 3" />
                      <Area type="monotone" dataKey="y" name="CCI" stroke="#a78bfa" fill="#a78bfa22" dot={false} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>
              </div>
            )}

            {/* ── Portfolio ── */}
            {chartTab === "portfolio" && results.portfolio && (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <ChartCard title="Portfolio Value Over Time">
                  <ResponsiveContainer width="100%" height={300}>
                    <AreaChart data={results.portfolio.portfolio_values?.filter((_, i) => i % 3 === 0)}>
                      <defs>
                        <linearGradient id="portGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={GOLD} stopOpacity={0.4} />
                          <stop offset="95%" stopColor={GOLD} stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="cashGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={GREEN} stopOpacity={0.3} />
                          <stop offset="95%" stopColor={GREEN} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={BORDER} />
                      <XAxis dataKey="date" tick={{ fill: GREY, fontSize: 9 }} interval={Math.floor(results.portfolio.portfolio_values.length / 8)} />
                      <YAxis tick={{ fill: GREY, fontSize: 10 }} tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} />
                      <Tooltip content={<CustomTooltip />} formatter={(v) => `$${v.toLocaleString()}`} />
                      <Legend wrapperStyle={{ color: GREY, fontSize: 11 }} />
                      <Area type="monotone" dataKey="value" name="Total Value" stroke={GOLD} fill="url(#portGrad)" dot={false} strokeWidth={2} />
                      <Area type="monotone" dataKey="cash" name="Cash" stroke={GREEN} fill="url(#cashGrad)" dot={false} strokeWidth={1.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartCard>

                <div style={{
                  display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16,
                }}>
                  <StatCard label="Strategy Return"
                    value={`${results.portfolio.summary.total_return_pct >= 0 ? "+" : ""}${results.portfolio.summary.total_return_pct?.toFixed(2)}%`}
                    color={results.portfolio.summary.total_return_pct >= 0 ? GREEN : RED} />
                  <StatCard label="Buy & Hold Return"
                    value={`${results.portfolio.summary.buy_hold_return_pct >= 0 ? "+" : ""}${results.portfolio.summary.buy_hold_return_pct?.toFixed(2)}%`}
                    color={results.portfolio.summary.buy_hold_return_pct >= 0 ? GREEN : RED} />
                </div>
              </div>
            )}

            {/* ── Trades ── */}
            {chartTab === "trades" && (
              <ChartCard title="Trade History">
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                        {["Date", "Type", "Price", "Shares", "Value", "Portfolio Value"].map(h => (
                          <th key={h} style={{ padding: "8px 12px", color: GOLD, textAlign: "left", letterSpacing: 1, fontWeight: 700, fontSize: 11 }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {results.portfolio?.trades?.map((t, i) => (
                        <tr key={i} style={{
                          borderBottom: `1px solid ${BORDER}22`,
                          background: i % 2 === 0 ? "transparent" : `${PANEL}88`,
                        }}>
                          <td style={{ padding: "8px 12px", color: GREY }}>{t.date}</td>
                          <td style={{ padding: "8px 12px" }}>
                            <span style={{
                              background: t.type === "BUY" ? `${GREEN}22` : `${RED}22`,
                              color: t.type === "BUY" ? GREEN : RED,
                              padding: "2px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11,
                            }}>{t.type}</span>
                          </td>
                          <td style={{ padding: "8px 12px", color: "#f0f0f0", fontFamily: "'JetBrains Mono', monospace" }}>${t.price?.toFixed(2)}</td>
                          <td style={{ padding: "8px 12px", color: GREY }}>{t.shares}</td>
                          <td style={{ padding: "8px 12px", color: "#f0f0f0", fontFamily: "'JetBrains Mono', monospace" }}>${t.value?.toLocaleString()}</td>
                          <td style={{ padding: "8px 12px", color: GOLD, fontFamily: "'JetBrains Mono', monospace" }}>${t.portfolio_value?.toLocaleString()}</td>
                        </tr>
                      ))}
                      {!results.portfolio?.trades?.length && (
                        <tr><td colSpan={6} style={{ padding: 32, textAlign: "center", color: GREY }}>No trades executed</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </ChartCard>
            )}

            {/* ── Log ── */}
            {chartTab === "log" && (
              <ChartCard title="Analysis Log">
                <div style={{
                  background: "#0d0d0d", borderRadius: 8, padding: 16,
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 12,
                  maxHeight: 500, overflowY: "auto",
                }}>
                  {results.log?.map((entry, i) => (
                    <div key={i} style={{
                      color: entry.tag === "gold" ? GOLD : entry.tag === "green" ? GREEN :
                        entry.tag === "red" ? RED : GREY,
                      padding: "2px 0", lineHeight: 1.6,
                    }}>
                      <span style={{ color: "#333", marginRight: 8 }}>›</span>
                      {entry.msg}
                    </div>
                  ))}
                </div>
              </ChartCard>
            )}
          </div>
        )}

        {/* Empty results state */}
        {activeTab === "results" && !results && (
          <div style={{
            textAlign: "center", padding: "80px 20px",
            color: GREY, fontSize: 16,
          }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>◈</div>
            <p>Run an analysis to see results</p>
            <button onClick={() => setActiveTab("params")} style={{
              background: GOLD, color: "#000", border: "none", borderRadius: 8,
              padding: "10px 24px", fontWeight: 700, cursor: "pointer", marginTop: 16,
            }}>Go to Parameters</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Helper Components ────────────────────────────────────────────────────────
const ChartCard = ({ title, children }) => (
  <div style={{
    background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20,
  }}>
    <h3 style={{ color: GOLD, margin: "0 0 16px", fontSize: 13, letterSpacing: 2, fontWeight: 700 }}>{title}</h3>
    {children}
  </div>
);

const SummaryItem = ({ label, value, color }) => (
  <div style={{ textAlign: "center" }}>
    <div style={{ color: GREY, fontSize: 10, letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
    <div style={{
      color: color || GOLD, fontSize: 18, fontWeight: 700,
      fontFamily: "'JetBrains Mono', monospace",
    }}>{value}</div>
  </div>
);
