import React, { useEffect, useMemo, useState } from 'react';
import { V2 } from './components/V2';
import { Header } from './components/Header';
import { Converter } from './components/Converter';
import { RateCard } from './components/RateCard';
import { DailySummaryCard, DailySummaryItem } from './components/DailySummaryCard';
import { TrendModal } from './components/TrendModal';
import { AlertsModal } from './components/AlertsModal';
import { ShareModal } from './components/ShareModal';
import { fetchLatestRates, fetchRateHistory } from './services/geminiService';
import { CurrencyRate, PriceAlert, TrendPeriod, TrendPoint } from './types';
import { INITIAL_RATES } from './constants';
import { ExternalLink, Info, TrendingDown, TrendingUp, WifiOff } from 'lucide-react';

type RateSnapshot = { ts: number; sell: number; buy?: number };

const HISTORY_KEY = 'nairawatch_rate_history_v1';
const WATCHLIST_KEY = 'nairawatch_watchlist_v1';
const CACHED_RATES_KEY = 'nairawatch_cached_rates_v1';
const REFRESH_LOG_KEY = 'nairawatch_refresh_log_v1';
const ALERTS_KEY = 'nairawatch_alerts_v1';
const HISTORY_MAX_DAYS = 8;
const HISTORY_MIN_INTERVAL_MS = 2 * 60 * 1000;
const HISTORY_MAX_POINTS = 2000;
const MANUAL_REFRESH_LIMIT = 3;
const REFRESH_WINDOW_MS = 60 * 60 * 1000;

const REGION_LABELS = ['All', 'Americas', 'Europe', 'Africa', 'Asia', 'Middle East', 'Oceania'] as const;
type RegionLabel = typeof REGION_LABELS[number];

const REGION_MAP: Record<string, Exclude<RegionLabel, 'All'>> = {
  USD: 'Americas',
  CAD: 'Americas',
  MXN: 'Americas',
  BRL: 'Americas',
  ARS: 'Americas',
  CLP: 'Americas',
  COP: 'Americas',
  PEN: 'Americas',

  GBP: 'Europe',
  EUR: 'Europe',
  CHF: 'Europe',
  SEK: 'Europe',
  NOK: 'Europe',
  DKK: 'Europe',
  PLN: 'Europe',
  CZK: 'Europe',
  HUF: 'Europe',
  RON: 'Europe',
  BGN: 'Europe',
  UAH: 'Europe',
  RUB: 'Europe',
  ISK: 'Europe',
  TRY: 'Europe',

  ZAR: 'Africa',
  GHS: 'Africa',
  XOF: 'Africa',
  XAF: 'Africa',
  KES: 'Africa',
  UGX: 'Africa',
  TZS: 'Africa',
  EGP: 'Africa',
  MAD: 'Africa',
  TND: 'Africa',
  DZD: 'Africa',
  ETB: 'Africa',

  CNY: 'Asia',
  JPY: 'Asia',
  INR: 'Asia',
  PKR: 'Asia',
  BDT: 'Asia',
  LKR: 'Asia',
  NPR: 'Asia',
  IDR: 'Asia',
  THB: 'Asia',
  VND: 'Asia',
  PHP: 'Asia',
  HKD: 'Asia',
  TWD: 'Asia',
  SGD: 'Asia',
  KRW: 'Asia',
  MYR: 'Asia',

  AED: 'Middle East',
  SAR: 'Middle East',
  ILS: 'Middle East',
  QAR: 'Middle East',
  KWD: 'Middle East',
  BHD: 'Middle East',
  OMR: 'Middle East',

  AUD: 'Oceania',
  NZD: 'Oceania',
};

const loadCachedRates = (): CurrencyRate[] => {
  try {
    const raw = window.localStorage.getItem(CACHED_RATES_KEY);
    if (!raw) return INITIAL_RATES;
    const parsed = JSON.parse(raw) as CurrencyRate[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_RATES;
  } catch {
    return INITIAL_RATES;
  }
};

const saveCachedRates = (rates: CurrencyRate[]) => {
  try {
    window.localStorage.setItem(CACHED_RATES_KEY, JSON.stringify(rates));
  } catch {}
};

const getRefreshLog = (): number[] => {
  try {
    const raw = window.localStorage.getItem(REFRESH_LOG_KEY);
    return raw ? (JSON.parse(raw) as number[]) : [];
  } catch {
    return [];
  }
};

const saveRefreshLog = (log: number[]) => {
  try {
    window.localStorage.setItem(REFRESH_LOG_KEY, JSON.stringify(log));
  } catch {}
};

const getRecentRefreshes = (): number[] =>
  getRefreshLog().filter((ts) => Date.now() - ts < REFRESH_WINDOW_MS);

const loadWatchlist = (): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => typeof item === 'string');
  } catch {
    return [];
  }
};

const saveWatchlist = (codes: string[]) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(codes));
  } catch {
    // Ignore quota or serialization errors
  }
};

const loadAlerts = (): PriceAlert[] => {
  try {
    const raw = window.localStorage.getItem(ALERTS_KEY);
    return raw ? (JSON.parse(raw) as PriceAlert[]) : [];
  } catch {
    return [];
  }
};

const saveAlerts = (alerts: PriceAlert[]) => {
  try {
    window.localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
  } catch {}
};

const appendRateHistory = (
  prev: Record<string, RateSnapshot[]>,
  rates: CurrencyRate[],
): Record<string, RateSnapshot[]> => {
  const now = Date.now();
  const cutoff = now - HISTORY_MAX_DAYS * 24 * 60 * 60 * 1000;
  const next: Record<string, RateSnapshot[]> = { ...prev };

  rates.forEach((rate) => {
    if (!Number.isFinite(rate.sell) || rate.sell <= 0) return;
    const list = [...(next[rate.code] || [])];
    const last = list[list.length - 1];
    const snap: RateSnapshot = { ts: now, sell: rate.sell, buy: rate.buy };

    if (last && now - last.ts < HISTORY_MIN_INTERVAL_MS && Math.abs(last.sell - rate.sell) < 0.0001) {
      list[list.length - 1] = snap;
    } else {
      list.push(snap);
    }

    const pruned = list.filter((point) => point.ts >= cutoff);
    if (pruned.length > HISTORY_MAX_POINTS) {
      next[rate.code] = pruned.slice(pruned.length - HISTORY_MAX_POINTS);
    } else {
      next[rate.code] = pruned;
    }
  });

  return next;
};

export default function App() {
  const [rates, setRates] = useState<CurrencyRate[]>(() => loadCachedRates());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshesRemaining, setRefreshesRemaining] = useState<number>(
    () => MANUAL_REFRESH_LIMIT - getRecentRefreshes().length,
  );
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [sources, setSources] = useState<string[]>([]);

  const [isOffline, setIsOffline] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>(() => {
    const saved = localStorage.getItem('nairawatch_theme');
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const isDarkMode = theme === 'system' ? systemDark : theme === 'dark';
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const changeTheme = (next: 'system' | 'light' | 'dark') => {
    setTheme(next);
    if (next === 'system') localStorage.removeItem('nairawatch_theme');
    else localStorage.setItem('nairawatch_theme', next);
  };

  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [trendPeriod, setTrendPeriod] = useState<TrendPeriod>('24h');
  const [trendSeriesByCode, setTrendSeriesByCode] = useState<Record<string, TrendPoint[]>>({});
  const [rateHistory, setRateHistory] = useState<Record<string, RateSnapshot[]>>({});
  const [regionFilter, setRegionFilter] = useState<RegionLabel>('All');
  const [watchlist, setWatchlist] = useState<string[]>(() => loadWatchlist());
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => loadAlerts());
  const [alertCode, setAlertCode] = useState<string | null>(null);
  const [showShare, setShowShare] = useState(false);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const toggleTheme = () => {
    changeTheme(isDarkMode ? 'light' : 'dark');
  };

  const loadRates = async (manual = false) => {
    if (manual) {
      const recent = getRecentRefreshes();
      if (recent.length >= MANUAL_REFRESH_LIMIT) {
        const oldestExpiry = recent[0] + REFRESH_WINDOW_MS;
        const minsLeft = Math.ceil((oldestExpiry - Date.now()) / 60000);
        setErrorMsg(`Refresh limit reached. Try again in ${minsLeft} minute${minsLeft !== 1 ? 's' : ''}.`);
        return;
      }
      const updated = [...recent, Date.now()];
      saveRefreshLog(updated);
      setRefreshesRemaining(MANUAL_REFRESH_LIMIT - updated.length);
    }

    setIsLoading(true);
    try {
      const data = await fetchLatestRates();

      if (data.isFallback) {
        // Keep the last verified quotes if this request could only return estimates.
        // A transient upstream failure should not replace usable cached data.
        const cached = (() => {
          try { return window.localStorage.getItem(CACHED_RATES_KEY); } catch { return null; }
        })();
        if (!cached) setRates(data.rates);
        if (!cached) setSources(data.sources);
        setIsOffline(true);
        setErrorMsg('');
      } else {
        setRates(data.rates);
        setSources(data.sources);
        setIsOffline(false);
        setErrorMsg('');
        const checkedAt = data.rates.find(rate => rate.checkedAt)?.checkedAt;
        setLastUpdated(checkedAt ? new Date(checkedAt) : new Date());
        saveCachedRates(data.rates);
      }
    } catch (err) {
      console.error('Unexpected error in App:', err);
      setIsOffline(true);
      setErrorMsg('');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRates();
    const interval = setInterval(loadRates, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Real hourly snapshots recorded by the worker (replaces old browser-stored history).
    let cancelled = false;
    fetchRateHistory('7d').then((snaps) => {
      if (cancelled || snaps.length === 0) return;
      const fromServer: Record<string, RateSnapshot[]> = {};
      snaps.forEach((snap) => {
        Object.entries(snap.r).forEach(([code, pair]) => {
          (fromServer[code] = fromServer[code] || []).push({ ts: snap.t, buy: pair[0], sell: pair[1] });
        });
      });
      setRateHistory((prev) => {
        const merged: Record<string, RateSnapshot[]> = { ...fromServer };
        Object.entries(prev).forEach(([code, list]) => {
          const lastServerTs = merged[code]?.length ? merged[code][merged[code].length - 1].ts : 0;
          const extra = list.filter((p) => p.ts > lastServerTs);
          if (extra.length) merged[code] = [...(merged[code] || []), ...extra];
        });
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    saveWatchlist(watchlist);
  }, [watchlist]);

  useEffect(() => {
    if (!rates.length || !alerts.length || isOffline) return;
    let changed = false;
    const updated = alerts.map((alert) => {
      const rate = rates.find((r) => r.code === alert.code);
      if (!rate || (rate.quality !== 'live' && rate.quality !== 'derived')) return alert;
      const current = alert.side === 'sell' ? rate.buy : rate.sell;
      const triggered =
        (alert.direction === 'above' && current >= alert.threshold) ||
        (alert.direction === 'below' && current <= alert.threshold);
      if (triggered && !alert.fired) {
        if (!('Notification' in window) || Notification.permission !== 'granted') return alert;
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(`NairaWatch: ${rate.code} Alert`, {
            body: `${rate.code} ${alert.side === 'sell' ? 'sell' : 'buy'} price (₦${current.toLocaleString()}) is ${alert.direction} ₦${alert.threshold.toLocaleString()}`,
          });
        }
        changed = true;
        return { ...alert, fired: true };
      }
      if (!triggered && alert.fired) {
        changed = true;
        return { ...alert, fired: false };
      }
      return alert;
    });
    if (changed) {
      setAlerts(updated);
      saveAlerts(updated);
    }
  }, [rates, isOffline]); // eslint-disable-line react-hooks/exhaustive-deps

  const addAlert = (alertData: Omit<PriceAlert, 'id' | 'fired'>) => {
    const newAlert: PriceAlert = {
      ...alertData,
      id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
      fired: false,
    };
    setAlerts((prev) => {
      const next = [...prev, newAlert];
      saveAlerts(next);
      return next;
    });
  };

  const removeAlert = (id: string) => {
    setAlerts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      saveAlerts(next);
      return next;
    });
  };

  useEffect(() => {
    if (rates.length === 0) return;
    // Only record real (non-fallback) rates, and keep them in memory only.
    if (isOffline) return;
    setRateHistory((prev) => appendRateHistory(prev, rates.filter(rate => rate.quality === 'live' || rate.quality === 'derived')));
  }, [rates, isOffline]);

  useEffect(() => {
    const periodMs = trendPeriod === '7d' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - periodMs;
    const next: Record<string, TrendPoint[]> = {};

    rates.forEach((rate) => {
      const series = rateHistory[rate.code];
      const windowPoints = series ? series.filter((p) => p.ts >= cutoff) : [];
      const spreadRatio =
        rate.sell > 0 ? Math.max(0.001, (rate.sell - rate.buy) / rate.sell) : 0.01;

      if (windowPoints.length >= 2) {
        next[rate.code] = windowPoints.map((p) => ({
          timestamp: new Date(p.ts).toISOString(),
          sell: p.sell,
          buy: p.buy ?? Math.max(0.01, p.sell * (1 - spreadRatio)),
        }));
      } else {
        next[rate.code] = [];
      }
    });

    setTrendSeriesByCode(next);
  }, [rates, trendPeriod, rateHistory]);

  const selectedRate = selectedCode ? rates.find((r) => r.code === selectedCode) || null : null;
  const selectedTrend = selectedRate ? trendSeriesByCode[selectedRate.code] || [] : [];

  const toggleWatch = (code: string) => {
    setWatchlist((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return Array.from(next);
    });
  };

  const filteredRates = useMemo(() => {
    if (regionFilter === 'All') return rates;
    return rates.filter((rate) => (REGION_MAP[rate.code] || 'Asia') === regionFilter);
  }, [rates, regionFilter]);

  const watchlistRates = useMemo(() => {
    if (watchlist.length === 0) return [] as CurrencyRate[];
    const byCode = rates.reduce<Record<string, CurrencyRate>>((acc, rate) => {
      acc[rate.code] = rate;
      return acc;
    }, {});
    return watchlist.map((code) => byCode[code]).filter(Boolean);
  }, [rates, watchlist]);

  const trendLeaders = useMemo(() => {
    const periodMs = trendPeriod === '7d' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const items = rates.map((rate) => {
      const series = rateHistory[rate.code] || [];
      if (series.length < 2) return { code: rate.code, pct: 0 };

      const now = Date.now();
      const target = now - periodMs;
      let first = series[0];
      for (let i = series.length - 1; i >= 0; i -= 1) {
        if (series[i].ts <= target) {
          first = series[i];
          break;
        }
      }
      const last = series[series.length - 1];
      const pct = first.sell > 0 ? ((last.sell - first.sell) / first.sell) * 100 : 0;
      return { code: rate.code, pct };
    });

    const gainers = [...items].sort((a, b) => b.pct - a.pct).slice(0, 3);
    const decliners = [...items].sort((a, b) => a.pct - b.pct).slice(0, 3);
    return { gainers, decliners };
  }, [rates, rateHistory, trendPeriod]);

  const dailySummary = useMemo(() => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const weekMs = 7 * dayMs;
    const target24 = now - dayMs;
    const target7d = now - weekMs;

    const formatNgn = (value: number) =>
      new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
    const formatPct = (value: number) =>
      `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

    const findAtOrBefore = (series: RateSnapshot[], targetTs: number) => {
      if (series.length === 0) return null;
      for (let i = series.length - 1; i >= 0; i -= 1) {
        if (series[i].ts <= targetTs) return series[i];
      }
      return series[0];
    };

    const stats = rates
      .map((rate) => {
        const series = rateHistory[rate.code] || [];
        if (series.length < 2) return null;

        const first24 = findAtOrBefore(series, target24);
        const first7d = findAtOrBefore(series, target7d);
        const lastPoint = series[series.length - 1];
        const currentSell = Number.isFinite(rate.sell) && rate.sell > 0 ? rate.sell : lastPoint.sell;

        if (!first24 || !first7d || first24.sell <= 0 || first7d.sell <= 0) return null;

        const delta24 = currentSell - first24.sell;
        const pct24 = (delta24 / first24.sell) * 100;

        const delta7d = currentSell - first7d.sell;
        const pct7d = (delta7d / first7d.sell) * 100;

        const window24 = series.filter((p) => p.ts >= target24);
        const sells24 = window24.map((p) => p.sell).filter((s) => Number.isFinite(s) && s > 0);
        const min24 = sells24.length > 0 ? Math.min(...sells24) : currentSell;
        const max24 = sells24.length > 0 ? Math.max(...sells24) : currentSell;
        return {
          code: rate.code,
          name: rate.name,
          delta24,
          pct24,
          delta7d,
          pct7d,
        };
      })
      .filter(Boolean) as Array<{
      code: string;
      name: string;
      delta24: number;
      pct24: number;
      delta7d: number;
      pct7d: number;
    }>;

    if (stats.length < 3) {
      return { isReady: false, items: [] as DailySummaryItem[] };
    }

    const topUp24 = [...stats].sort((a, b) => b.pct24 - a.pct24)[0];
    const topDown24 = [...stats].sort((a, b) => a.pct24 - b.pct24)[0];
    const biggestWeekMove = [...stats].sort((a, b) => Math.abs(b.pct7d) - Math.abs(a.pct7d))[0];
    const items: DailySummaryItem[] = [
      {
        key: 'top_up_24h',
        code: topUp24.code,
        name: topUp24.name,
        value: `24h +₦${formatNgn(Math.abs(topUp24.delta24))} (${formatPct(topUp24.pct24)})`,
        tone: 'up',
      },
      {
        key: 'top_down_24h',
        code: topDown24.code,
        name: topDown24.name,
        value: `24h -₦${formatNgn(Math.abs(topDown24.delta24))} (${formatPct(topDown24.pct24)})`,
        tone: 'down',
      },
      {
        key: 'week_mover',
        code: biggestWeekMove.code,
        name: biggestWeekMove.name,
        value: `7d ${biggestWeekMove.pct7d >= 0 ? '+' : ''}₦${formatNgn(Math.abs(biggestWeekMove.delta7d))} (${formatPct(biggestWeekMove.pct7d)})`,
        tone: biggestWeekMove.pct7d >= 0 ? 'up' : 'down',
      },
    ];

    return { isReady: true, items };
  }, [rates, rateHistory]);

  const currencyNameByCode = useMemo(() => {
    return rates.reduce<Record<string, string>>((acc, rate) => {
      acc[rate.code] = rate.name;
      return acc;
    }, {});
  }, [rates]);

  return <>
    <V2 rates={rates} watchlist={watchlist} alerts={alerts} history={trendSeriesByCode} period={trendPeriod} setPeriod={setTrendPeriod} toggleWatch={toggleWatch} addAlert={addAlert} removeAlert={removeAlert} sources={sources} offline={isOffline} loading={isLoading} updated={lastUpdated} refresh={() => loadRates(true)} share={() => setShowShare(true)} isDark={isDarkMode} theme={theme} setTheme={changeTheme} toggleTheme={toggleTheme} error={errorMsg} />
    {showShare && <ShareModal rates={rates} watchlist={watchlist} onClose={() => setShowShare(false)} />}
  </>;
}
