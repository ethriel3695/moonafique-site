export const money = (amount: number | null, currency = "USD") => amount === null ? "Not available" : new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100);
