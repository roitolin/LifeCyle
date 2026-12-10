export type ServiceVatAmount = number | string | null;

export const SERVICE_VAT_LABEL = 'VAT included in service price';
export const SERVICE_VAT_HELP = 'Enter 0 if no VAT applies. Leave blank if the amount is unknown.';

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

export function formatServiceVat(amount?: ServiceVatAmount): string {
  return amount == null ? 'Not recorded' : peso.format(Number(amount));
}

export function parseServiceVat(input: string): number | undefined {
  const amount = input.trim();
  if (amount === '') return undefined;

  const value = Number(amount);
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount) || !Number.isFinite(value)) {
    throw new Error('Enter VAT as a peso amount with up to two decimal places.');
  }

  return value;
}
