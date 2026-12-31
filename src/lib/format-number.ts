const numberFormatter = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

export const formatNumber = (value: number) => numberFormatter.format(value);
