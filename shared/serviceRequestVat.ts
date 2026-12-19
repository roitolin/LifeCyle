export type ServiceVatAmount = number | string | null;

export const SERVICE_VAT_LABEL = 'VAT included in service price';

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

export function formatServiceVat(amount?: ServiceVatAmount): string {
  return amount == null ? 'Not recorded' : peso.format(Number(amount));
}
