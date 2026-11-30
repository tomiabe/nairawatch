import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, ArrowRightLeft, BarChart3, Bell, BellOff, Check, ChevronDown, ChevronRight, Clock3, Database, Globe, HelpCircle, Info, LayoutGrid, Monitor, Moon, Plus, RefreshCw, Search, Settings, Share2, Star, Sun, Trash2, TrendingUp, X } from 'lucide-react';
import { CurrencyRate, PriceAlert, TrendPeriod, TrendPoint } from '../types';
import { Converter } from './Converter';
import { TrendChart } from './TrendChart';

type Page = 'overview' | 'rates' | 'detail' | 'economy' | 'alerts' | 'settings' | 'data';
type Props = {
  rates: CurrencyRate[]; watchlist: string[]; alerts: PriceAlert[];
  history: Record<string, TrendPoint[]>; period: TrendPeriod; setPeriod: (p: TrendPeriod) => void;
  toggleWatch: (code: string) => void; addAlert: (a: Omit<PriceAlert, 'id' | 'fired'>) => void;
  removeAlert: (id: string) => void; sources: string[]; offline: boolean; loading: boolean;
  updated: Date; refresh: () => void; share: () => void; isDark: boolean;
  theme: 'system' | 'light' | 'dark'; setTheme: (theme: 'system' | 'light' | 'dark') => void;
  toggleTheme: () => void; error: string;
};
type Indicator = { id: string; label: string; value: number; year: string; suffix: string; prefix: string; description: string };
type AlertDraft = { code: string; side: 'buy' | 'sell'; direction: 'above' | 'below'; threshold: number };

const money = (n: number) => `₦${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const quality = (rate: CurrencyRate, offline: boolean) => offline ? (rate.checkedAt ? 'Last checked quote' : 'Estimate') : rate.quality === 'live' ? 'Reported' : rate.quality === 'derived' ? 'Derived' : rate.quality === 'ai' ? 'AI estimate' : 'Estimate';
const formatIndicator = (item: Indicator) => item.label === 'Foreign investment' && Math.abs(item.value) >= 1e9
  ? `$${(item.value / 1e9).toLocaleString(undefined, { maximumFractionDigits: 2 })}bn`
  : `${item.prefix}${item.value.toLocaleString(undefined, { maximumFractionDigits: item.suffix ? 1 : 0 })}${item.suffix}`;
const nav = [
  { id: 'overview', label: 'Overview', Icon: LayoutGrid },
  { id: 'rates', label: 'Rates', Icon: TrendingUp },
  { id: 'economy', label: 'Economy', Icon: Globe },
  { id: 'alerts', label: 'Alerts', Icon: Bell },
  { id: 'settings', label: 'Settings', Icon: Settings },
  { id: 'data', label: 'About our data', Icon: HelpCircle },
] as const;
const indicatorSpecs = [
  { id: 'FP.CPI.TOTL.ZG', label: 'Inflation', prefix: '', suffix: '%', description: 'Annual consumer price change', Icon: Activity },
  { id: 'NY.GDP.PCAP.CD', label: 'GDP per person', prefix: '$', suffix: '', description: 'Economic output per person', Icon: BarChart3 },
  { id: 'BX.KLT.DINV.CD.WD', label: 'Foreign investment', prefix: '$', suffix: '', description: 'Net inflows into Nigeria', Icon: Globe },
] as const;

export function V2({ rates, watchlist, alerts, history, period, setPeriod, toggleWatch, addAlert, removeAlert, sources, offline, loading, updated, refresh, share, isDark, theme, setTheme, toggleTheme, error }: Props) {
  const [page, setPage] = useState<Page>('overview');
  const [code, setCode] = useState('USD');
  const [search, setSearch] = useState('');
  const [market, setMarket] = useState<'parallel' | 'reference'>('parallel');
  const [direction, setDirection] = useState<'above' | 'below'>('below');
  const [threshold, setThreshold] = useState('');
  const [alertSide, setAlertSide] = useState<'buy' | 'sell'>('buy');
  const [alertForm, setAlertForm] = useState(false);
  const [confirmation, setConfirmation] = useState<AlertDraft | null>(null);
  const [blockedView, setBlockedView] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [manageData, setManageData] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState(() => localStorage.getItem('nairawatch_default_currency') || 'USD');
  const [permission, setPermission] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const [economicData, setEconomicData] = useState<Indicator[]>([]);
  const [inflationHistory, setInflationHistory] = useState<Array<{ year: string; value: number }>>([]);
  const [economyStatus, setEconomyStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [economyRetry, setEconomyRetry] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  const stale = !loading && !offline && now - updated.getTime() > 15 * 60_000;
  const rate = rates.find(r => r.code === code) || rates[0];
  const selectedHistory = rate ? history[rate.code] || [] : [];
  const filtered = useMemo(() => rates.filter(r => `${r.code} ${r.name}`.toLowerCase().includes(search.toLowerCase())), [rates, search]);
  const lastQuote = rate?.checkedAt ? new Date(rate.checkedAt) : updated;
  const quoteUnavailable = !loading && offline && (!rate?.checkedAt || rate.quality === 'estimate');
  const movement = selectedHistory.length > 1 ? (() => {
    const first = selectedHistory[0].sell;
    const last = selectedHistory[selectedHistory.length - 1].sell;
    return first > 0 ? ((last - first) / first) * 100 : null;
  })() : null;

  const go = (next: Page) => { setPage(next); setAlertForm(false); setConfirmation(null); setBlockedView(false); window.scrollTo(0, 0); };
  const openRate = (nextCode: string) => { setCode(nextCode); go('detail'); };
  const openAlert = (nextCode?: string) => { if (nextCode) setCode(nextCode); go('alerts'); setAlertForm(true); };

  useEffect(() => {
    if (page !== 'economy' || economicData.length) return;
    let cancelled = false;
    setEconomyStatus('loading');
    Promise.all(indicatorSpecs.map(async spec => {
      const response = await fetch(`https://api.worldbank.org/v2/country/NGA/indicator/${spec.id}?format=json&per_page=20`);
      if (!response.ok) throw new Error('Indicators unavailable');
      const data = await response.json();
      const valid = (data[1] || []).filter((entry: { value: number | null }) => entry.value !== null);
      const point = valid[0];
      return { item: point ? { ...spec, value: point.value, year: point.date } as Indicator : null, history: spec.id === 'FP.CPI.TOTL.ZG' ? valid.slice(0, 5).reverse().map((entry: { date: string; value: number }) => ({ year: entry.date, value: entry.value })) : [] };
    })).then(results => {
      if (cancelled) return;
      setEconomicData(results.map(result => result.item).filter(Boolean) as Indicator[]);
      setInflationHistory(results[0]?.history || []);
      setEconomyStatus(results.some(result => result.item) ? 'idle' : 'error');
    }).catch(() => { if (!cancelled) setEconomyStatus('error'); });
    return () => { cancelled = true; };
  }, [page, economicData.length, economyRetry]);

  async function saveAlert(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(threshold);
    if (!rate || !Number.isFinite(value) || value <= 0) return;
    let nextPermission = permission;
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') nextPermission = await Notification.requestPermission();
    else if (typeof Notification !== 'undefined') nextPermission = Notification.permission;
    setPermission(nextPermission);
    const draft: AlertDraft = { code: rate.code, side: alertSide, direction, threshold: value };
    addAlert(draft);
    setConfirmation(draft);
    setAlertForm(false);
    setThreshold('');
    window.scrollTo(0, 0);
  }
  const deleteAlert = alerts.find(alert => alert.id === deleteId);
  const alertRate = deleteAlert ? rates.find(item => item.code === deleteAlert.code) : null;
  const changePeriod = (next: TrendPeriod) => setPeriod(next);
  const periodTabs = <div className="v2-tabs" role="group" aria-label="History period">
    <button className={period === '24h' ? 'active' : ''} onClick={() => changePeriod('24h')} aria-pressed={period === '24h'}>1D</button>
    <button className={period === '7d' ? 'active' : ''} onClick={() => changePeriod('7d')} aria-pressed={period === '7d'}>1W</button>
    <button disabled title="Longer history is still being collected">1M</button>
    <button disabled title="Longer history is still being collected">1Y</button>
  </div>;
  const rateRow = (item: CurrencyRate) => <div className="v2-rate-row" key={item.code}>
    <button className="v2-rate-identity" onClick={() => openRate(item.code)}><span className="v2-flag">{item.flag}</span><span><strong>{item.code}</strong><small>{item.name}</small></span></button>
    <button className="v2-star" onClick={() => toggleWatch(item.code)} aria-label={`${watchlist.includes(item.code) ? 'Remove' : 'Add'} ${item.code} ${watchlist.includes(item.code) ? 'from' : 'to'} watchlist`}><Star size={18} fill={watchlist.includes(item.code) ? 'currentColor' : 'none'}/></button>
    <div className="v2-rate-price"><small>{market === 'reference' ? 'Reference' : 'You buy'}</small><strong>{market === 'reference' ? (item.official ? money(item.official) : 'Unavailable') : money(item.sell)}</strong></div>
    <div className="v2-rate-price"><small>You sell</small><strong>{market === 'reference' ? '—' : money(item.buy)}</strong></div>
    <span className="v2-quality">{market === 'reference' ? 'Reference' : quality(item, offline)}</span>
    <span className="v2-updated">{item.checkedAt ? new Date(item.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Unavailable'}</span>
    <button className="v2-row-arrow" onClick={() => openRate(item.code)} aria-label={`View ${item.code} details`}><ChevronRight size={18}/></button>
  </div>;
  const back = (label: string, onClick: () => void, extraClass = '') => <button className={`v2-back ${extraClass}`} onClick={onClick}><ArrowLeft size={16}/>{label}</button>;
  const alertSummary = (item: AlertDraft) => `${item.code} ${item.side} rate ${item.direction === 'below' ? 'falls below' : 'rises above'} ${money(item.threshold)}`;

  return <div className="v2-shell">
    <aside className="v2-sidebar">
      <button className="v2-brand" onClick={() => go('overview')}><span>₦</span>NairaWatch</button>
      <nav aria-label="Main navigation">{nav.map(({ id, label, Icon }) => <button key={id} className={page === id || (page === 'detail' && id === 'rates') ? 'active' : ''} onClick={() => go(id)}><Icon size={19}/>{label}</button>)}</nav>
    </aside>
    <div className="v2-main">
      <header className={`v2-topbar ${page === 'overview' ? 'v2-topbar-overview' : ''}`}>
        <button className="v2-mobile-brand" onClick={() => go('overview')}><span>₦</span>NairaWatch</button>
        <div className="v2-top-actions">
          <button className="v2-search-action" onClick={() => go('rates')} aria-label="Search currencies"><Search size={18}/><span>Search currencies</span></button>
          <button className="v2-icon" onClick={toggleTheme} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>{isDark ? <Sun size={19}/> : <Moon size={19}/>}</button>
          <button className="v2-icon v2-mobile-settings" onClick={() => go('settings')} aria-label="Settings"><Settings size={19}/></button>
        </div>
      </header>
      <main className="v2-content">
        {!loading && !offline && (stale || error) && <div className="v2-notice" role="status">{error || 'Rates may be out of date. Refresh to check for newer data.'}<button onClick={refresh}>Refresh</button></div>}
        {page === 'overview' && <>
          <div className="v2-heading"><h1>Your naira overview</h1><p>Rates and currencies you follow</p></div>
          <div className="v2-overview-top">
            <section className="v2-feature"><div className="v2-feature-top"><h2>{rate?.name || 'Currency'} to naira</h2><label className="v2-pair"><span className="sr-only">Featured currency</span><select value={rate?.code || ''} onChange={e => setCode(e.target.value)}>{rates.map(item => <option key={item.code} value={item.code}>{item.flag} {item.code} / NGN</option>)}</select></label></div>
              <div className="v2-feature-value">{loading && !rate?.checkedAt ? 'Checking rate' : quoteUnavailable ? 'Quote unavailable' : rate ? money(rate.sell) : 'Checking rate'}</div>
              {movement !== null && !offline && <p className="v2-movement">{movement >= 0 ? 'Up' : 'Down'} {Math.abs(movement).toFixed(1)}% over {period === '24h' ? 'one day' : 'one week'}</p>}
              <p className="v2-rate-meta">{loading ? 'Checking the latest rate' : offline ? rate?.checkedAt ? 'Live quote unavailable. Showing the last checked quote.' : 'Live quote unavailable. Showing an estimate.' : `${quality(rate, false)} parallel market buy price`}{!loading && <span> · {offline ? `Last checked ${lastQuote.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `Checked ${updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}</span>}</p>
            </section>
            <Converter key={defaultCurrency} rates={rates} variant="v2" defaultCurrency={defaultCurrency} offline={offline}/>
          </div>
          <div className="v2-overview-grid">
            <section className="v2-card"><div className="v2-section-head"><div><h2>How the rate has moved</h2><p>{rate?.code} parallel market buy rate, in naira</p></div>{periodTabs}</div><div className="v2-chart"><TrendChart points={selectedHistory} period={period} variant="v2"/></div></section>
            <section className="v2-card v2-watchlist"><div className="v2-section-head"><div><h2>Your watchlist</h2><p>Keep your currencies close</p></div><button className="v2-icon v2-add-watch" onClick={() => go('rates')} aria-label="Add currencies"><Plus size={20}/></button></div>{watchlist.length ? <div>{rates.filter(item => watchlist.includes(item.code)).map(item => <button className="v2-watch-row" key={item.code} onClick={() => openRate(item.code)}><span className="v2-flag">{item.flag}</span><span><strong>{item.code}</strong><small>{item.name}</small></span><strong>{money(item.sell)}</strong></button>)}</div> : <div className="v2-empty"><p>No currencies pinned yet.</p><button className="v2-link" onClick={() => go('rates')}>Explore rates <ArrowRight size={16}/></button></div>}</section>
          </div>
          <button className="v2-economy-link" onClick={() => go('economy')}><span className="v2-economy-icon"><Globe size={22}/></span><span><strong>See the bigger picture</strong><small>Explore inflation, purchasing power and Nigeria's economy over time</small></span><b>Explore the economy <ArrowRight size={18}/></b></button>
        </>}
        {page === 'rates' && <>
          <div className="v2-heading"><h1>Explore exchange rates</h1><p>Compare currencies against the Nigerian naira</p></div>
          <section className="v2-card v2-rates-card"><div className="v2-rates-tools"><label className="v2-search"><Search size={19}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by currency or country" aria-label="Search currencies"/></label><label className="v2-market"><span className="sr-only">Rate type</span><select value={market} onChange={event => setMarket(event.target.value as 'parallel' | 'reference')}><option value="parallel">Parallel market</option><option value="reference">Reference rate</option></select><ChevronDown size={16}/></label></div>
            <div className="v2-rate-head"><span>Currency</span><span>{market === 'reference' ? 'Reference rate' : 'You buy'}</span><span>You sell</span><span>Rate type</span><span>Last updated</span></div>
            <div className="v2-list">{filtered.map(rateRow)}{filtered.length === 0 && <p>No currencies found. Try another search.</p>}</div><p className="v2-footnote">{market === 'reference' ? 'Reference rates are not dealer buy or sell quotes.' : "You buy at the dealer's selling price. You sell at the dealer's buying price."}</p>
          </section>
          <button className="v2-info-link" onClick={() => go('data')}><Info size={20}/><span><strong>Understand these rates</strong><small>Reported quotes come from market sources. Derived rates use a reference rate and market premium.</small></span><b>About our data <ArrowRight size={16}/></b></button>
        </>}
        {page === 'detail' && rate && <>
          {back('All rates', () => go('rates'))}
          <div className="v2-heading v2-detail-heading"><div><h1><span className="v2-detail-flag">{rate.flag}</span>{rate.name} to naira</h1><p>{rate.code} / NGN · Parallel market</p></div><div className="v2-actions"><button className="v2-button secondary" onClick={() => toggleWatch(rate.code)}><Star size={17}/>{watchlist.includes(rate.code) ? 'Remove from watchlist' : 'Add to watchlist'}</button><button className="v2-button" onClick={() => openAlert(rate.code)}><Bell size={17}/>Create alert</button></div></div>
          {quoteUnavailable ? <section className="v2-card v2-unavailable"><span className="v2-state-icon"><Clock3 size={24}/></span><h2>No recent quote available</h2><p>We could not retrieve a recent {rate.code} market quote. Check again later or view the reference rate.</p><p>Last successful update: unavailable</p><button className="v2-button" onClick={refresh}><RefreshCw size={18}/>Try again</button>{rate.official && <button className="v2-button secondary" onClick={() => { setMarket('reference'); go('rates'); }}>View reference rate</button>}</section> : <>
            <div className="v2-detail-cards"><div className="v2-feature"><p>You buy {rate.code}</p><div className="v2-feature-value">{money(rate.sell)}</div>{movement !== null && !offline && <small className="v2-green">{movement >= 0 ? 'Up' : 'Down'} {Math.abs(movement).toFixed(1)}% over {period === '24h' ? 'one day' : 'one week'}</small>}</div><div className="v2-card"><p>You sell {rate.code}</p><div className="v2-detail-value">{money(rate.buy)}</div></div><div className="v2-card v2-quote-card"><h2><Info size={18}/> About this quote</h2><p>{quality(rate, offline)} market quote</p><p>{offline ? 'Live quote unavailable' : rate.lastUpdated ? `Source updated ${new Date(rate.lastUpdated).toLocaleString()}` : rate.checkedAt ? `Checked ${new Date(rate.checkedAt).toLocaleString()} · source time unavailable` : 'Source update time unavailable'}</p><p>Source details available below</p></div></div>
            <div className="v2-detail-lower"><section className="v2-card"><div className="v2-section-head"><div><h2>Rate history</h2><p>You buy {rate.code} · naira per {rate.code}</p></div>{periodTabs}</div><div className="v2-chart"><TrendChart points={selectedHistory} period={period} variant="v2"/></div></section><section className="v2-card v2-source-card"><h2><Info size={18}/> Source and method</h2><p>{quality(rate, offline)} quote from available market sources. Prices can vary by location, provider and amount.</p><strong>Sources consulted for this update</strong><p>{sources.length ? sources.join(', ') : 'Source unavailable'}</p><button className="v2-link" onClick={() => go('data')}>How rates are calculated <ArrowRight size={16}/></button><div className="v2-source-actions"><button className="v2-link" onClick={share}><Share2 size={16}/> Share rate</button><button className="v2-link" onClick={refresh}><RefreshCw size={16}/> Refresh</button></div></section></div>
          </>}
        </>}
        {page === 'alerts' && confirmation && <section className="v2-confirmation-wrap"><div className="v2-card v2-confirmation"><span className="v2-success-icon"><Check size={25}/></span><h1>Your alert is ready</h1><p>We will notify you when the {alertSummary(confirmation)}.</p><div className="v2-confirmation-details"><span>Currency <strong>{confirmation.code} / NGN</strong></span><span>Target <strong>{confirmation.direction === 'below' ? 'Below' : 'Above'} {money(confirmation.threshold)}</strong></span></div><p><Bell size={17}/>Keep this tab open to receive browser notifications.</p>{permission !== 'granted' && <p>Notifications are not enabled in this browser. You can still save this target and enable them later.</p>}<div className="v2-actions"><button className="v2-button" onClick={() => { setConfirmation(null); setBlockedView(permission === 'denied'); }}>View alerts</button><button className="v2-button secondary" onClick={() => go('overview')}>Back to overview</button></div></div></section>}
        {page === 'alerts' && !confirmation && blockedView && <><div className="v2-heading">{back('Overview', () => go('overview'))}<h1>Notifications are blocked</h1><p>Change your browser settings to receive alerts</p></div><section className="v2-card v2-state-card"><span className="v2-state-icon"><BellOff size={24}/></span><h2>Allow notifications</h2><p>Open your browser's site settings for NairaWatch and allow notifications. Then return here and try again.</p><div className="v2-hint">Your saved alerts remain here. Keep this tab open after enabling notifications.</div><button className="v2-button" onClick={() => setPermission(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)}>Check permission</button><button className="v2-button secondary" onClick={() => setBlockedView(false)}>Back to alerts</button></section></>}
        {page === 'alerts' && !confirmation && !blockedView && alertForm && <><div className="v2-heading">{back('All alerts', () => setAlertForm(false))}<h1>Create a rate alert</h1><p>Choose the rate you want to follow and when to be notified</p></div><div className="v2-alert-layout"><form className="v2-card v2-form" onSubmit={saveAlert}><h2>Alert details</h2><label>Currency<select value={rate?.code || ''} onChange={event => setCode(event.target.value)}>{rates.map(item => <option key={item.code} value={item.code}>{item.flag} {item.name} ({item.code})</option>)}</select></label><fieldset className="v2-rate-choices"><legend>Rate to follow</legend><div>{(['buy', 'sell'] as const).map(side => <button key={side} type="button" className={`v2-rate-choice ${alertSide === side ? 'selected' : ''}`} aria-pressed={alertSide === side} onClick={() => setAlertSide(side)}><strong>You {side} {rate?.code}</strong><small>Currently {rate ? money(side === 'buy' ? rate.sell : rate.buy) : 'unavailable'}</small></button>)}</div></fieldset><div className="v2-threshold"><label>Notify me when the rate is<select value={direction} onChange={event => setDirection(event.target.value as 'above' | 'below')}><option value="below">Below</option><option value="above">Above</option></select></label><label>Target in naira<input type="number" min="0.01" step="any" required value={threshold} onChange={event => setThreshold(event.target.value)} placeholder="Enter an amount"/></label></div><div className="v2-hint">{threshold ? `Notify me when the ${rate?.code} ${alertSide} rate ${direction === 'below' ? 'falls below' : 'rises above'} ${money(Number(threshold) || 0)}.` : 'Enter a target rate to see your alert summary.'}</div><button className="v2-button v2-full-button" type="submit">Create alert</button></form><aside className="v2-card v2-alert-help"><Bell size={22}/><h2>How alerts work</h2><p>Allow browser notifications to receive an alert when the rate reaches your target. Keep this tab open for updates.</p><p>Notification permission will be requested when you create the alert.</p></aside></div><p className="v2-footnote">{offline ? 'Live rates are unavailable. Alerts will resume when a market quote returns.' : 'Quotes can vary by provider, location and amount.'}</p></>}
        {page === 'alerts' && !confirmation && !blockedView && !alertForm && <><div className="v2-heading v2-inner-heading">{back('Overview', () => go('overview'))}<h1>Your alerts</h1><p>Follow the rates that matter to you</p></div>{alerts.length ? <><button className="v2-button v2-create-alert" onClick={() => openAlert()}><Plus size={19}/>Create alert</button><div className="v2-alerts">{alerts.map(item => { const itemRate = rates.find(r => r.code === item.code); return <section className="v2-card v2-alert" key={item.id}><div className="v2-section-head"><strong>{itemRate?.flag} {item.code} / NGN</strong><button className="v2-icon" onClick={() => setDeleteId(item.id)} aria-label={`Delete ${item.code} alert`}><Trash2 size={18}/></button></div><h2>{item.direction === 'below' ? 'Below' : 'Above'} {money(item.threshold)}</h2><p>You {item.side === 'sell' ? 'sell' : 'buy'} {item.code} · Current {itemRate ? money(item.side === 'sell' ? itemRate.buy : itemRate.sell) : 'unavailable'}</p><span className="v2-green">{item.fired ? 'Triggered' : 'Watching'}</span></section>; })}</div><p className="v2-footnote">Keep this tab open to receive browser notifications.</p></> : <section className="v2-card v2-state-card v2-alert-empty"><span className="v2-state-icon"><Bell size={24}/></span><h2>No alerts yet</h2><p>Choose a currency and target rate. We will notify you when it reaches your target while this tab is open.</p><button className="v2-button v2-full-button" onClick={() => openAlert()}><Plus size={18}/>Create alert</button></section>}{permission === 'denied' && <button className="v2-link" onClick={() => setBlockedView(true)}>Notifications are blocked. See how to enable them <ArrowRight size={16}/></button>}</>}
        {page === 'economy' && <><div className="v2-heading v2-inner-heading">{back('Overview', () => go('overview'))}<h1>Nigeria in context</h1><p>Explore the economy and your purchasing power</p></div>{economyStatus === 'loading' && <p>Loading indicators…</p>}{economyStatus === 'error' && <section className="v2-card"><h2>Indicators are unavailable</h2><p>We could not load the World Bank data.</p><button className="v2-link" onClick={() => { setEconomyStatus('idle'); setEconomyRetry(n => n + 1); }}>Try again</button></section>}<div className="v2-indicators">{economicData.map(item => { const Icon = indicatorSpecs.find(spec => spec.id === item.id)?.Icon || Activity; return <section className="v2-card" key={item.id}><div className="v2-section-head"><h2>{item.label}</h2><Icon size={19}/></div><div className="v2-detail-value">{formatIndicator(item)}</div><p>{item.description}</p><p className="v2-footnote">World Bank · {item.year}</p></section>; })}</div><div className="v2-economy-lower"><section className="v2-card v2-inflation-card"><h2>What inflation means for you</h2><p>When prices rise, the same amount of money buys less. Explore how consumer prices have changed over time.</p>{inflationHistory.length > 1 && <div className="v2-bars" role="img" aria-label="Inflation history by year">{inflationHistory.map(point => <div key={point.year}><span style={{ height: `${Math.max(8, Math.min(100, point.value / Math.max(...inflationHistory.map(x => x.value)) * 100))}%` }}/><small>{point.year}</small></div>)}</div>}<p className="v2-footnote">World Bank data · Reporting periods may be revised.</p></section><section className="v2-card v2-confidence-card"><Info size={21}/><h2>Read the numbers with confidence</h2><p>Each indicator has its own source, reporting period and definition. See what it measures before comparing it.</p><button className="v2-link" onClick={() => go('data')}>About these indicators <ArrowRight size={16}/></button></section></div></>}
        {page === 'settings' && <><div className="v2-heading v2-inner-heading">{back('Overview', () => go('overview'))}<h1>Settings</h1><p>Make NairaWatch work for you</p></div><div className="v2-settings-layout"><div className="v2-settings-main"><section className="v2-card"><h2><Monitor size={20}/> Appearance</h2><label className="v2-setting-label">Theme</label><p>Choose how NairaWatch looks on this device</p><div className="v2-theme-options" role="group" aria-label="Theme">{(['system', 'light', 'dark'] as const).map(option => <button key={option} type="button" className={`v2-button secondary ${theme === option ? 'selected' : ''}`} aria-pressed={theme === option} onClick={() => setTheme(option)}>{option[0].toUpperCase() + option.slice(1)}</button>)}</div></section><section className="v2-card v2-preference-card"><h2><Database size={20}/> Rate preferences</h2><div><span><strong>Default currency</strong><small>The currency shown first in your converter</small></span><label className="v2-form"><span className="sr-only">Default currency</span><select value={defaultCurrency} onChange={event => { setDefaultCurrency(event.target.value); localStorage.setItem('nairawatch_default_currency', event.target.value); }}>{rates.map(item => <option key={item.code} value={item.code}>{item.flag} {item.code}</option>)}</select></label></div></section><section className="v2-card v2-notifications-card"><h2><Bell size={20}/> Notifications</h2><p>Manage browser permission for your rate alerts. Your tab needs to be open to receive them.</p><div><span>Browser permission: {permission === 'default' ? 'Not requested' : permission}</span>{permission === 'default' ? <button className="v2-link" onClick={async () => { if (typeof Notification !== 'undefined') setPermission(await Notification.requestPermission()); }}>Enable notifications</button> : permission === 'denied' ? <button className="v2-link" onClick={() => { go('alerts'); setBlockedView(true); }}>How to enable notifications</button> : null}</div></section></div><aside className="v2-settings-side"><section className="v2-card v2-data-highlight"><h2>Your data on this device</h2><p>Your watchlist, alerts and preferences are stored in this browser. Clearing browser data may remove them.</p><button className="v2-link" onClick={() => setManageData(!manageData)}>Manage saved data <ArrowRight size={16}/></button>{manageData && <div className="v2-manage-data"><p>{watchlist.length} saved currencies · {alerts.length} alerts</p><button onClick={() => watchlist.forEach(toggleWatch)} disabled={!watchlist.length}>Clear watchlist</button><button onClick={() => alerts.forEach(item => removeAlert(item.id))} disabled={!alerts.length}>Clear alerts</button></div>}</section><button className="v2-about-link" onClick={() => go('data')}>About our data <ArrowRight size={17}/></button></aside></div></>}
        {page === 'data' && <><div className="v2-heading v2-inner-heading">{back('Overview', () => go('overview'))}<h1>About our data</h1><p>Understand where the numbers come from and what they mean</p></div><div className="v2-data-layout"><div className="v2-data-main"><section className="v2-card"><h2><Activity size={20}/>Exchange rates</h2><p>Rates reflect different kinds of information. Each quote should show its source, update time and how it was produced.</p><dl className="v2-definition"><div><dt>Reported</dt><dd>A quote obtained from an available market source.</dd></div><div><dt>Derived</dt><dd>An estimate calculated from a reference rate and market premium.</dd></div><div><dt>Unavailable</dt><dd>No sufficiently recent market quote is available for this currency.</dd></div></dl><p>{sources.length ? `Current sources: ${sources.join(', ')}` : 'Current sources are unavailable.'}</p></section><section className="v2-card"><h2><TrendingUp size={20}/>Economic indicators</h2><p>Inflation tracks consumer prices. GDP per person divides economic output by population. Foreign investment measures investment flows from abroad.</p><p>Each indicator shows its source and reporting year. World Bank figures may be revised and update on different schedules.</p><a className="v2-link" href="https://data.worldbank.org/country/nigeria" target="_blank" rel="noreferrer">Explore World Bank data <ArrowRight size={16}/></a></section></div><aside className="v2-card v2-freshness-card"><Clock3 size={21}/><h2>A note on freshness</h2><p>A recent update time does not guarantee a rate is available from every provider. Always check the source and confirm a quote before a transaction.</p></aside></div></>}
      </main>
      {(page === 'overview' || page === 'rates') && <nav className="v2-mobile-nav" aria-label="Mobile navigation">{nav.slice(0, 4).map(({ id, label, Icon }) => <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)}><Icon size={20}/><span>{label}</span></button>)}</nav>}
    </div>
    {deleteAlert && <div className="v2-overlay" role="presentation"><div className="v2-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title"><span className="v2-delete-icon"><Trash2 size={22}/></span><h2 id="delete-title">Delete this alert?</h2><p>You will no longer be notified when the {alertRate?.name || deleteAlert.code} {deleteAlert.side || 'buy'} rate {deleteAlert.direction === 'below' ? 'falls below' : 'rises above'} {money(deleteAlert.threshold)}.</p><button className="v2-button danger" onClick={() => { removeAlert(deleteAlert.id); setDeleteId(null); }}>Delete alert</button><button autoFocus className="v2-button secondary" onClick={() => setDeleteId(null)}>Keep alert</button></div></div>}
  </div>;
}
