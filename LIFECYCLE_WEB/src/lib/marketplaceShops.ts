import { createMarketplaceResource, earliestShopExpiry } from '@/hooks/useMarketplaceResource'
import { supabase } from '@/lib/supabase'

export const shopDirectoryResource = createMarketplaceResource(async () => {
  const { data, error } = await supabase
    .from('funeral_shops')
    .select('id, shopName, shopAddress, shopPhoneNumber, shopImageUrl, businessName, generalLocation, paidUntil')
    .eq('status', 'live')
    .gt('paidUntil', new Date().toISOString())
    .order('shopName', { ascending: true })

  if (error) throw error
  const rows = data ?? []
  const shops = rows.map(row => ({
    id: String(row.id),
    shopName: String(row.shopName || ''),
    shopAddress: String(row.shopAddress || ''),
    shopPhoneNumber: String(row.shopPhoneNumber || ''),
    shopImageUrl: row.shopImageUrl ? String(row.shopImageUrl) : null,
    businessName: String(row.businessName || ''),
    generalLocation: String(row.generalLocation || ''),
  }))
  return { data: shops, expiresAt: earliestShopExpiry(rows.map(row => row.paidUntil)) }
})
