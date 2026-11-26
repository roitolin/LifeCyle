-- Combine equivalent permissive policy branches within their existing roles.
-- The catalog keeps its separate authenticated-only administrator access policies.
set local lock_timeout = '3s';
set local statement_timeout = '60s';

-- announcements
drop policy "Authenticated users can read active announcements" on public."announcements";
drop policy "Root admins can read all announcements" on public."announcements";

create policy "announcements select access" on public."announcements"
  for select to "authenticated"
  using (((status = 'active'::text) AND (("expiresAt" IS NULL) OR ("expiresAt" > now())))
    or (current_user_can_manage_users()));

-- app_feedback
drop policy "Users can manage feedback" on public."app_feedback";
drop policy "Users can insert feedback" on public."app_feedback";
drop policy "Administrators can remove feedback" on public."app_feedback";

create policy "app_feedback insert access" on public."app_feedback"
  for insert to "authenticated"
  with check (("userId" = (select auth.uid())));

create policy "app_feedback update access" on public."app_feedback"
  for update to "authenticated"
  using (("userId" = (select auth.uid())))
  with check (("userId" = (select auth.uid())));

create policy "app_feedback delete access" on public."app_feedback"
  for delete to "authenticated"
  using (("userId" = (select auth.uid()))
    or (EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND (NOT COALESCE(u.disabled, false))))));

-- app_feedback_replies
drop policy "Users can manage feedback replies" on public."app_feedback_replies";
drop policy "Administrators can remove feedback replies" on public."app_feedback_replies";

create policy "app_feedback_replies insert access" on public."app_feedback_replies"
  for insert to "authenticated"
  with check (("userId" = (select auth.uid())));

create policy "app_feedback_replies update access" on public."app_feedback_replies"
  for update to "authenticated"
  using (("userId" = (select auth.uid())))
  with check (("userId" = (select auth.uid())));

create policy "app_feedback_replies delete access" on public."app_feedback_replies"
  for delete to "authenticated"
  using (("userId" = (select auth.uid()))
    or (EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND (NOT COALESCE(u.disabled, false))))));

-- funeral_balance_payments
drop policy "Assigned shops can record cash balance payments" on public."funeral_balance_payments";
drop policy "Customers can submit their balance payment" on public."funeral_balance_payments";

create policy "funeral_balance_payments insert access" on public."funeral_balance_payments"
  for insert to "authenticated"
  with check (((method = 'cash'::text) AND (EXISTS ( SELECT 1
   FROM funeral_service_requests r
  WHERE ((r.id = funeral_balance_payments.request_id) AND (r."shopId" = ( SELECT auth.uid() AS uid))))))
    or ((submitted_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM funeral_service_requests r
  WHERE ((r.id = funeral_balance_payments.request_id) AND (r."requesterId" = ( SELECT auth.uid() AS uid)))))));

-- funeral_product_feedback
drop policy "Admins can moderate product feedback" on public."funeral_product_feedback";
drop policy "Users can delete their own product feedback" on public."funeral_product_feedback";

create policy "funeral_product_feedback delete access" on public."funeral_product_feedback"
  for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM users app_user
  WHERE ((app_user.id = (select auth.uid())) AND (app_user.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or ("userId" = (select auth.uid())));

-- funeral_product_images
drop policy "Shop owners can manage images" on public."funeral_product_images";
drop policy "Allow anonymous users to read funeral product images" on public."funeral_product_images";

create policy "funeral_product_images insert access" on public."funeral_product_images"
  for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_images."productId") AND (p."shopId" = (select auth.uid()))))));

create policy "funeral_product_images update access" on public."funeral_product_images"
  for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_images."productId") AND (p."shopId" = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_images."productId") AND (p."shopId" = (select auth.uid()))))));

create policy "funeral_product_images delete access" on public."funeral_product_images"
  for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_images."productId") AND (p."shopId" = (select auth.uid()))))));

-- funeral_product_ratings
drop policy "Admins can moderate product ratings" on public."funeral_product_ratings";
drop policy "Users can delete their own product ratings" on public."funeral_product_ratings";

create policy "funeral_product_ratings delete access" on public."funeral_product_ratings"
  for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM users app_user
  WHERE ((app_user.id = (select auth.uid())) AND (app_user.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or ("userId" = (select auth.uid())));

-- funeral_product_variations
drop policy "Shop owners can manage variations" on public."funeral_product_variations";
drop policy "Allow anonymous users to read funeral product variations" on public."funeral_product_variations";

create policy "funeral_product_variations insert access" on public."funeral_product_variations"
  for insert to "authenticated"
  with check ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_variations."productId") AND (p."shopId" = (select auth.uid()))))));

create policy "funeral_product_variations update access" on public."funeral_product_variations"
  for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_variations."productId") AND (p."shopId" = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_variations."productId") AND (p."shopId" = (select auth.uid()))))));

create policy "funeral_product_variations delete access" on public."funeral_product_variations"
  for delete to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_variations."productId") AND (p."shopId" = (select auth.uid()))))));

-- funeral_products
drop policy "Allow anonymous users to read active funeral products" on public."funeral_products";
drop policy "Anyone can view active products" on public."funeral_products";
drop policy "Shop owners can view all their products" on public."funeral_products";

create policy "funeral_products select public" on public."funeral_products"
  for select to public
  using ((active = true)
    or ("shopId" = (select auth.uid())));

-- funeral_service_requests
drop policy "Admins can view all requests" on public."funeral_service_requests";
drop policy "Family members can view shared service requests" on public."funeral_service_requests";
drop policy "Requesters can view their own requests" on public."funeral_service_requests";
drop policy "Shop owners can view requests for their shop" on public."funeral_service_requests";
drop policy "Admins can update all requests" on public."funeral_service_requests";
drop policy "Requesters can update their own requests" on public."funeral_service_requests";
drop policy "Shop owners can update requests for their shop" on public."funeral_service_requests";

create policy "funeral_service_requests select access" on public."funeral_service_requests"
  for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or (EXISTS ( SELECT 1
   FROM service_request_members member
  WHERE ((member.service_request_id = member.id) AND (member.user_id = (select auth.uid())) AND (member.status = 'active'::text))))
    or ("requesterId" = (select auth.uid()))
    or (EXISTS ( SELECT 1
   FROM funeral_shops fs
  WHERE ((fs.id = funeral_service_requests."shopId") AND (fs.id = (select auth.uid()))))));

create policy "funeral_service_requests update access" on public."funeral_service_requests"
  for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or ("requesterId" = (select auth.uid()))
    or (EXISTS ( SELECT 1
   FROM funeral_shops fs
  WHERE ((fs.id = funeral_service_requests."shopId") AND (fs.id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or ("requesterId" = (select auth.uid()))
    or (EXISTS ( SELECT 1
   FROM funeral_shops fs
  WHERE ((fs.id = funeral_service_requests."shopId") AND (fs.id = (select auth.uid()))))));

-- funeral_shop_packages
drop policy "Shop owners can manage funeral shop packages" on public."funeral_shop_packages";

create policy "funeral_shop_packages insert access" on public."funeral_shop_packages"
  for insert to "authenticated"
  with check (("shopId" = (select auth.uid())));

create policy "funeral_shop_packages update access" on public."funeral_shop_packages"
  for update to "authenticated"
  using (("shopId" = (select auth.uid())))
  with check (("shopId" = (select auth.uid())));

create policy "funeral_shop_packages delete access" on public."funeral_shop_packages"
  for delete to "authenticated"
  using (("shopId" = (select auth.uid())));

-- funeral_shop_payout_accounts
drop policy "Confirmed downpayment customers can view balance receivers" on public."funeral_shop_payout_accounts";
drop policy "funeral_shop_payout_accounts_select_own" on public."funeral_shop_payout_accounts";

create policy "funeral_shop_payout_accounts select access" on public."funeral_shop_payout_accounts"
  for select to "authenticated"
  using ((active AND "verifiedByAdmin" AND (EXISTS ( SELECT 1
   FROM funeral_service_requests r
  WHERE ((r."shopId" = funeral_shop_payout_accounts."shopId") AND (r."requesterId" = ( SELECT auth.uid() AS uid)) AND (r."paymentOption" = 'downpayment'::text) AND (r."remainingBalance" > (0)::numeric) AND (r."paymentVerifiedAt" IS NOT NULL) AND (r.status = ANY (ARRAY['payment_verified'::text, 'awaiting_customer_confirmation'::text, 'completed'::text]))))))
    or ("shopId" = (select auth.uid())));

-- funeral_shops
drop policy "Allow anonymous users to read verified funeral shops" on public."funeral_shops";
drop policy "Anyone can view live shops" on public."funeral_shops";
drop policy "Anyone can view verified shops" on public."funeral_shops";
drop policy "Shop owners can view their own shop" on public."funeral_shops";
drop policy "Admins can update shop status" on public."funeral_shops";
drop policy "Shop owners can update their shop" on public."funeral_shops";

create policy "funeral_shops select public" on public."funeral_shops"
  for select to public
  using (((status = 'verified'::text) OR (status = 'live'::text))
    or (id = (select auth.uid())));

create policy "funeral_shops update access" on public."funeral_shops"
  for update to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or (id = (select auth.uid())))
  with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))
    or (id = (select auth.uid())));

-- shop_payments
drop policy "Admins can read payments" on public."shop_payments";
drop policy "Sellers can read their own payments" on public."shop_payments";

create policy "shop_payments select access" on public."shop_payments"
  for select to "authenticated"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['super_admin'::text, 'admin'::text])))))
    or ((select auth.uid()) = "shopId"));

-- user_blocks
drop policy "Users can manage their blocks" on public."user_blocks";
drop policy "Users can see if they are blocked" on public."user_blocks";

create policy "user_blocks select access" on public."user_blocks"
  for select to "authenticated"
  using (("blockerId" = (select auth.uid()))
    or ("blockedId" = (select auth.uid())));

create policy "user_blocks insert access" on public."user_blocks"
  for insert to "authenticated"
  with check (("blockerId" = (select auth.uid())));

create policy "user_blocks update access" on public."user_blocks"
  for update to "authenticated"
  using (("blockerId" = (select auth.uid())))
  with check (("blockerId" = (select auth.uid())));

create policy "user_blocks delete access" on public."user_blocks"
  for delete to "authenticated"
  using (("blockerId" = (select auth.uid())));

-- users
drop policy "Admins can read all user profiles" on public."users";
drop policy "Users can read their own profile" on public."users";
drop policy "Admins can update user profiles" on public."users";
drop policy "Users can update their own basic profile" on public."users";

create policy "users select access" on public."users"
  for select to "authenticated"
  using ((current_user_can_read_all_users())
    or (( SELECT auth.uid() AS uid) = id));

create policy "users update access" on public."users"
  for update to "authenticated"
  using ((current_user_can_manage_users())
    or (( SELECT auth.uid() AS uid) = id))
  with check ((current_user_can_manage_users())
    or (( SELECT auth.uid() AS uid) = id));
