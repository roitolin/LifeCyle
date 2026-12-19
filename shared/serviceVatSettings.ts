import type { SupabaseClient } from '@supabase/supabase-js';

export const SERVICE_VAT_RATE_HELP =
  'This rate applies to the full price of every service accepted after you save it. The price already includes VAT.';

export async function getServiceVatRate(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.from('service_vat_settings').select('rate').eq('id', 1).single();
  if (error) throw error;
  return data.rate == null ? '' : String(data.rate);
}

export async function saveServiceVatRate(client: SupabaseClient, input: string): Promise<string> {
  const text = input.trim();
  const rate = Number(text);
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) || rate > 100) {
    throw new Error('Enter a percentage from 0 to 100 with up to two decimal places.');
  }
  const { data, error } = await client.from('service_vat_settings')
    .update({ rate }).eq('id', 1).select('rate').single();
  if (error) throw error;
  return String(data.rate);
}
