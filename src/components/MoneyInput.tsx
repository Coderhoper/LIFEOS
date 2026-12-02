type Props = { amount: string; currency: string; rate: string; onChange: (field: 'amount' | 'currency' | 'rate', value: string) => void; currencies?: string[] }
export function MoneyInput({ amount, currency, rate, onChange, currencies = ['KES','USD','EUR','GBP'] }: Props) {
  return <div className="money-input">
    <label>Amount<input inputMode="decimal" value={amount} onChange={(event) => onChange('amount', event.target.value)} /></label>
    <label>Currency<select value={currency} onChange={(event) => onChange('currency', event.target.value)}>{currencies.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label>FX rate<input inputMode="decimal" value={rate} onChange={(event) => onChange('rate', event.target.value)} placeholder="Enter a verified rate" /></label>
  </div>
}
