import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRightLeft, Calculator, Search, Check, ChevronDown } from 'lucide-react';
import { CurrencyRate, CurrencyCode } from '../types';
import { EMOJI_STYLE } from './emojiStyles';
import { convertAmount } from '../services/conversion.js';

interface ConverterProps {
    rates: CurrencyRate[];
    variant?: 'v2';
    defaultCurrency?: string;
    offline?: boolean;
}

interface CurrencySelectProps {
    label: string;
    value: string;
    onChange: (code: string) => void;
    rates: CurrencyRate[];
    includeNaira?: boolean;
    compact?: boolean;
}

const CurrencySelect: React.FC<CurrencySelectProps> = ({ label, value, onChange, rates, includeNaira = true, compact = false }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState("");
    const wrapperRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const pickerRef = useRef<HTMLDivElement>(null);
    const closePicker = () => { setIsOpen(false); triggerRef.current?.focus(); };

    // Combine NGN + rates for the list
    const allCurrencies = [
        ...(includeNaira ? [{ code: CurrencyCode.NGN, name: 'Nigerian Naira', flag: '🇳🇬' }] : []),
        ...rates
    ];

    const selectedCurrency = allCurrencies.find(c => c.code === value) || allCurrencies[0];

    const filtered = allCurrencies.filter(c =>
        c.code.toLowerCase().includes(search.toLowerCase()) ||
        c.name.toLowerCase().includes(search.toLowerCase())
    );

    // Click outside handler
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && pickerRef.current) { event.preventDefault(); closePicker(); }
            if (event.key === 'Tab' && pickerRef.current && window.matchMedia('(max-width: 700px)').matches) {
                const elements = Array.from(pickerRef.current.querySelectorAll<HTMLElement>('button, input'));
                const first = elements[0], last = elements[elements.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => { document.removeEventListener("mousedown", handleClickOutside); document.removeEventListener('keydown', handleKeyDown); };
    }, [wrapperRef]);

    // Reset search when opening
    useEffect(() => {
        if (isOpen) setSearch("");
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen || !window.matchMedia('(max-width: 700px)').matches) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = previous; };
    }, [isOpen]);

    return (
        <div className={compact ? 'v2-compact-select' : 'space-y-2'} ref={wrapperRef}>
            <label className={compact ? 'sr-only' : 'text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block'}>
                {label}
            </label>
            <div className="relative">
                <button
                    type="button"
                    ref={triggerRef}
                    onClick={() => setIsOpen(!isOpen)}
                    aria-expanded={isOpen}
                    aria-label={`${label}: ${selectedCurrency.code}`}
                    className={compact ? 'v2-compact-select-trigger' : 'w-full bg-slate-100 dark:bg-slate-800 border border-transparent hover:border-emerald-500/50 hover:bg-slate-200 dark:hover:bg-slate-700/50 rounded-xl px-3 py-3 flex items-center justify-between transition-all group'}
                >
                    <div className="flex items-center gap-3 overflow-hidden">
                        <span className="text-2xl flex-shrink-0 leading-none" style={EMOJI_STYLE}>
                          {selectedCurrency.flag}
                        </span>
                        <div className="text-left min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white leading-tight truncate">
                                {selectedCurrency.code}
                            </div>
                            <div className="text-xs text-slate-500 group-hover:text-slate-600 dark:text-slate-400 dark:group-hover:text-slate-300 font-medium truncate">
                                {selectedCurrency.name}
                            </div>
                        </div>
                    </div>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {isOpen && (
                    <div ref={pickerRef} role="dialog" aria-label="Choose a currency" aria-modal="true" className="v2-picker-dialog absolute top-full left-0 right-0 mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl ring-1 ring-black/5 z-50 overflow-hidden flex flex-col max-h-[320px]">
                        <div className="v2-picker-header"><button type="button" onClick={closePicker} aria-label="Back to converter"><ArrowLeft size={20}/></button><div><strong>Choose a currency</strong><span>Select the currency you want to buy</span></div></div>
                        <div className="p-2 border-b border-slate-100 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                                <input
                                    type="text"
                                    placeholder="Search currency..."
                                    aria-label="Search currencies"
                                    className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 rounded-lg text-sm border-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white placeholder-slate-400"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div className="overflow-y-auto flex-1 custom-scrollbar">
                            {filtered.map(currency => (
                                <button
                                    key={currency.code}
                                    onClick={() => {
                                        onChange(currency.code);
                                        closePicker();
                                    }}
                                    className={`v2-picker-option w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${value === currency.code ? 'selected' : ''}`}
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="text-2xl leading-none" style={EMOJI_STYLE}>
                                          {currency.flag}
                                        </span>
                                        <div className="text-left">
                                            <div className="font-medium text-slate-700 dark:text-slate-200">
                                                {currency.code}
                                            </div>
                                            <div className="text-xs text-slate-500">{currency.name}</div>
                                        </div>
                                    </div>
                                    {value === currency.code && <Check className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
                                </button>
                            ))}
                            {filtered.length === 0 && (
                                <div className="p-8 text-center">
                                    <p className="text-sm text-slate-500">No currency found</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export const Converter: React.FC<ConverterProps> = ({ rates, variant, defaultCurrency = 'USD', offline = false }) => {
    const [amount, setAmount] = useState<string>(variant === 'v2' ? '5' : '1');
    const [v2Currency, setV2Currency] = useState(defaultCurrency);
    const [v2Side, setV2Side] = useState<'buy' | 'sell'>('buy');
    const [fromCurrency, setFromCurrency] = useState<string>(CurrencyCode.USD);
    const [toCurrency, setToCurrency] = useState<string>(CurrencyCode.NGN);
    const result = convertAmount(amount, fromCurrency, toCurrency, rates);
    const conversionRate = convertAmount('1', fromCurrency, toCurrency, rates);

    const handleSwap = () => {
        setFromCurrency(toCurrency);
        setToCurrency(fromCurrency);
    };

    if (variant === 'v2') {
        const selected = rates.find(r => r.code === v2Currency);
        const quote = v2Side === 'buy' ? selected?.sell : selected?.buy;
        const n = Number(amount);
        const total = amount !== '' && Number.isFinite(n) && n >= 0 && quote ? n * quote : null;
        return <section className="v2-card v2-converter">
            <div className="v2-section-head"><h2>Convert currency</h2><button type="button" className="v2-icon" onClick={() => setV2Side(side => side === 'buy' ? 'sell' : 'buy')} aria-label="Switch between buying and selling"><ArrowRightLeft size={18}/></button></div>
            <div className="v2-converter-fields"><div className="v2-converter-input"><label htmlFor="v2-amount">Amount to {v2Side}</label><input id="v2-amount" type="number" min="0" step="any" value={amount} onChange={e => setAmount(e.target.value)} aria-label={`Amount to ${v2Side}`}/><CurrencySelect label="Currency" value={v2Currency} onChange={setV2Currency} rates={rates} includeNaira={false} compact/></div><div className="v2-converter-output"><span>Estimated {v2Side === 'buy' ? 'cost' : 'amount received'}</span><strong>{total === null ? 'Unavailable' : `₦${total.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</strong></div></div>
            <p>{quote ? `${v2Side === 'buy' ? 'Buying' : 'Selling'} ${v2Currency} at ₦${quote.toLocaleString()} per unit · ${offline || selected?.quality === 'ai' || selected?.quality === 'estimate' || selected?.quality === 'derived' ? 'estimate' : 'reported quote'}` : 'Rate unavailable'}</p>
        </section>;
    }

    return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl p-6 border border-slate-100 dark:border-slate-800 relative transition-colors duration-300">
            {/* Background Decoration with clipping */}
            <div className="absolute inset-0 overflow-hidden rounded-2xl pointer-events-none">
                <div className="absolute top-0 right-0 p-4 opacity-5 dark:opacity-10 dark:text-slate-50">
                    <Calculator size={120} />
                </div>
            </div>

            <div className="relative z-10">
                <h2 className="text-xl font-bold text-slate-800 dark:text-white mb-6 flex items-center">
                    <Calculator className="mr-2 h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    Convert currency
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-[1fr,auto,1fr] gap-4 items-start">
                    {/* From Input */}
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 ">Amount you have</label>
                            <div className="relative">
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    aria-label="Amount you have"
                                    value={amount}
                                    onChange={(e) => setAmount(e.target.value)}
                                    className="block w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4 text-2xl font-bold text-slate-900 dark:text-white focus:border-emerald-500 focus:ring-emerald-500 dark:focus:ring-emerald-500/50 transition-colors"
                                    placeholder="0.00"
                                />
                            </div>
                        </div>

                        <CurrencySelect
                            label="From"
                            value={fromCurrency}
                            onChange={setFromCurrency}
                            rates={rates}
                        />
                    </div>

                    {/* Swap Button */}
                    <div className="flex justify-center md:pt-16">
                        <button
                            onClick={handleSwap}
                            className="p-3 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-emerald-100 dark:hover:bg-emerald-900/30 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-500 dark:text-slate-400 transition-all shadow-sm border border-slate-200 dark:border-slate-700 active:scale-95 z-20"
                            aria-label="Swap currencies"
                        >
                            <ArrowRightLeft className="h-6 w-6" />
                        </button>
                    </div>

                    {/* To Output */}
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 ">Estimated amount you receive</label>
                            <div className="relative block w-full rounded-xl border border-emerald-100 dark:border-emerald-900/30 bg-emerald-50/50 dark:bg-emerald-900/10 p-4">
                                <div className="text-2xl font-bold text-emerald-900 dark:text-emerald-400 text-left md:text-right w-full truncate">
                                    {result === null ? 'Unavailable' : result.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                </div>
                            </div>
                        </div>

                        <CurrencySelect
                            label="To"
                            value={toCurrency}
                            onChange={setToCurrency}
                            rates={rates}
                        />
                    </div>
                </div>

                <div className="mt-8 flex justify-center">
                    <p className="text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-center gap-2 bg-slate-50 dark:bg-slate-800/50 px-4 py-2 rounded-2xl max-w-fit">
                        <span>{conversionRate === null ? 'Rate unavailable' : `1 ${fromCurrency} ≈ ${conversionRate.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${toCurrency}`}</span>
                        <span className="hidden sm:inline text-slate-300">•</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Estimated parallel market rate</span>
                    </p>
                </div>
            </div>
        </div>
    );
};
