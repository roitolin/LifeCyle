-- Support foreign-key checks and evaluate the current user once per query.
set local lock_timeout = '3s';
set local statement_timeout = '60s';

create index if not exists "admin_audit_logs_targetUserId_idx" on public."admin_audit_logs" ("targetUserId");
create index if not exists "funeral_service_requests_handledByShopId_idx" on public."funeral_service_requests" ("handledByShopId");
create index if not exists "funeral_service_requests_variationId_idx" on public."funeral_service_requests" ("variationId");
create index if not exists "messages_senderId_idx" on public."messages" ("senderId");
create index if not exists "admin_settlement_account_updated_by_idx" on public."admin_settlement_account" ("updated_by");
create index if not exists "announcements_createdBy_idx" on public."announcements" ("createdBy");
create index if not exists "app_download_settings_updated_by_idx" on public."app_download_settings" ("updated_by");
create index if not exists "app_feedback_replies_userId_idx" on public."app_feedback_replies" ("userId");
create index if not exists "app_feedback_userId_idx" on public."app_feedback" ("userId");
create index if not exists "death_certificate_requests_processed_by_idx" on public."death_certificate_requests" ("processed_by");
create index if not exists "death_certificate_requests_requested_by_idx" on public."death_certificate_requests" ("requested_by");
create index if not exists "funeral_product_ratings_userId_idx" on public."funeral_product_ratings" ("userId");
create index if not exists "home_hero_content_updated_by_idx" on public."home_hero_content" ("updated_by");
create index if not exists "service_request_documents_assignee_id_idx" on public."service_request_documents" ("assignee_id");
create index if not exists "service_request_documents_created_by_idx" on public."service_request_documents" ("created_by");
create index if not exists "service_request_documents_verified_by_idx" on public."service_request_documents" ("verified_by");
create index if not exists "account_deletion_requests_resolved_by_idx" on public."account_deletion_requests" ("resolved_by");
create index if not exists "funeral_product_feedback_userId_idx" on public."funeral_product_feedback" ("userId");
-- The legacy tables can already be absent when replaying the earlier PayMongo cleanup.
do $migration$
begin
  if to_regclass('public.paymongo_service_webhook_events') is not null then
    create index if not exists "paymongo_service_webhook_events_requestId_idx"
      on public.paymongo_service_webhook_events ("requestId");
  end if;
  if to_regclass('public.paymongo_webhook_events') is not null then
    create index if not exists "paymongo_webhook_events_paymentId_idx"
      on public.paymongo_webhook_events ("paymentId");
  end if;
end;
$migration$;
create index if not exists "service_payment_milestones_created_by_idx" on public."service_payment_milestones" ("created_by");
create index if not exists "service_payment_milestones_quote_id_idx" on public."service_payment_milestones" ("quote_id");
create index if not exists "service_payment_milestones_submitted_by_idx" on public."service_payment_milestones" ("submitted_by");
create index if not exists "service_payment_milestones_verified_by_idx" on public."service_payment_milestones" ("verified_by");
create index if not exists "service_request_members_invited_by_idx" on public."service_request_members" ("invited_by");
create index if not exists "service_request_quotes_created_by_idx" on public."service_request_quotes" ("created_by");
create index if not exists "service_request_quotes_shop_id_idx" on public."service_request_quotes" ("shop_id");
create index if not exists "shop_follows_shopId_idx" on public."shop_follows" ("shopId");
create index if not exists "shop_schedule_events_related_service_request_id_idx" on public."shop_schedule_events" ("related_service_request_id");
create index if not exists "support_messages_userId_idx" on public."support_messages" ("userId");
create index if not exists "user_blocks_blockedId_idx" on public."user_blocks" ("blockedId");

alter policy "account_activity_owner_read" on public."account_activity_log"
  using ((user_id = (select auth.uid())));

alter policy "Users can create deletion requests" on public."account_deletion_requests"
  with check (((select auth.uid()) = user_id));

alter policy "Users can read their deletion requests" on public."account_deletion_requests"
  using ((((select auth.uid()) = user_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Users and admins can update deletion requests" on public."account_deletion_requests"
  using ((((select auth.uid()) = user_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))))
  with check ((((select auth.uid()) = user_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "account_owner_read" on public."account_login_activity"
  using ((user_id = (select auth.uid())));

alter policy "account_session_owner_read" on public."account_sessions"
  using ((user_id = (select auth.uid())));

alter policy "Admins can view permitted login activity" on public."admin_login_activity"
  using ((("adminId" = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM users viewer
  WHERE ((viewer.id = (select auth.uid())) AND (viewer.role = 'super_admin'::text))))));

alter policy "Users can manage feedback" on public."app_feedback"
  using (("userId" = (select auth.uid())));

alter policy "Users can insert feedback" on public."app_feedback"
  with check (("userId" = (select auth.uid())));

alter policy "Users can manage feedback replies" on public."app_feedback_replies"
  using (("userId" = (select auth.uid())));

alter policy "Users can delete ratings" on public."app_ratings"
  using (("userId" = (select auth.uid())));

alter policy "Users can insert ratings" on public."app_ratings"
  with check (("userId" = (select auth.uid())));

alter policy "Users can update ratings" on public."app_ratings"
  using (("userId" = (select auth.uid())));

alter policy "Users can access their conversations" on public."conversations"
  using (((select auth.uid()) = ANY (participants)));

alter policy "Admins can moderate product feedback" on public."funeral_product_feedback"
  using ((EXISTS ( SELECT 1
   FROM users app_user
  WHERE ((app_user.id = (select auth.uid())) AND (app_user.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Users can delete their own product feedback" on public."funeral_product_feedback"
  using (("userId" = (select auth.uid())));

alter policy "Verified buyers can post product feedback" on public."funeral_product_feedback"
  with check ((("userId" = (select auth.uid())) AND has_verified_casket_order("productId") AND is_valid_funeral_review_target("productId", "shopId", "productKey")));

alter policy "Verified buyers can update product feedback" on public."funeral_product_feedback"
  using (("userId" = (select auth.uid())))
  with check ((("userId" = (select auth.uid())) AND has_verified_casket_order("productId") AND is_valid_funeral_review_target("productId", "shopId", "productKey")));

alter policy "Shop owners can manage images" on public."funeral_product_images"
  using ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_images."productId") AND (p."shopId" = (select auth.uid()))))));

alter policy "Admins can moderate product ratings" on public."funeral_product_ratings"
  using ((EXISTS ( SELECT 1
   FROM users app_user
  WHERE ((app_user.id = (select auth.uid())) AND (app_user.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Users can delete their own product ratings" on public."funeral_product_ratings"
  using (("userId" = (select auth.uid())));

alter policy "Verified buyers can submit product ratings" on public."funeral_product_ratings"
  with check ((("userId" = (select auth.uid())) AND has_verified_casket_order("productId") AND is_valid_funeral_review_target("productId", "shopId", "productKey")));

alter policy "Verified buyers can update product ratings" on public."funeral_product_ratings"
  using (("userId" = (select auth.uid())))
  with check ((("userId" = (select auth.uid())) AND has_verified_casket_order("productId") AND is_valid_funeral_review_target("productId", "shopId", "productKey")));

alter policy "Shop owners can manage variations" on public."funeral_product_variations"
  using ((EXISTS ( SELECT 1
   FROM funeral_products p
  WHERE ((p.id = funeral_product_variations."productId") AND (p."shopId" = (select auth.uid()))))));

alter policy "Shop owners can delete their products" on public."funeral_products"
  using (("shopId" = (select auth.uid())));

alter policy "Shop owners can insert products" on public."funeral_products"
  with check (("shopId" = (select auth.uid())));

alter policy "Admins can view all products" on public."funeral_products"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Shop owners can view all their products" on public."funeral_products"
  using (("shopId" = (select auth.uid())));

alter policy "Shop owners can update their products" on public."funeral_products"
  using (("shopId" = (select auth.uid())));

alter policy "Requesters can create their own requests" on public."funeral_service_requests"
  with check (("requesterId" = (select auth.uid())));

alter policy "Admins can view all requests" on public."funeral_service_requests"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Family members can view shared service requests" on public."funeral_service_requests"
  using ((EXISTS ( SELECT 1
   FROM service_request_members member
  WHERE ((member.service_request_id = member.id) AND (member.user_id = (select auth.uid())) AND (member.status = 'active'::text)))));

alter policy "Requesters can view their own requests" on public."funeral_service_requests"
  using (("requesterId" = (select auth.uid())));

alter policy "Shop owners can view requests for their shop" on public."funeral_service_requests"
  using ((EXISTS ( SELECT 1
   FROM funeral_shops fs
  WHERE ((fs.id = funeral_service_requests."shopId") AND (fs.id = (select auth.uid()))))));

alter policy "Admins can update all requests" on public."funeral_service_requests"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Requesters can update their own requests" on public."funeral_service_requests"
  using (("requesterId" = (select auth.uid())));

alter policy "Shop owners can update requests for their shop" on public."funeral_service_requests"
  using ((EXISTS ( SELECT 1
   FROM funeral_shops fs
  WHERE ((fs.id = funeral_service_requests."shopId") AND (fs.id = (select auth.uid()))))));

alter policy "Shop owners can manage funeral shop packages" on public."funeral_shop_packages"
  using (("shopId" = (select auth.uid())))
  with check (("shopId" = (select auth.uid())));

alter policy "Anyone can view active funeral shop packages" on public."funeral_shop_packages"
  using (((active = true) OR ("shopId" = (select auth.uid()))));

alter policy "funeral_shop_payout_accounts_select_own" on public."funeral_shop_payout_accounts"
  using (("shopId" = (select auth.uid())));

alter policy "Shop owners can insert their shop" on public."funeral_shops"
  with check ((id = (select auth.uid())));

alter policy "Admins can view all shops" on public."funeral_shops"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Shop owners can view their own shop" on public."funeral_shops"
  using ((id = (select auth.uid())));

alter policy "Admins can update shop status" on public."funeral_shops"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Shop owners can update their shop" on public."funeral_shops"
  using ((id = (select auth.uid())));

alter policy "Users can delete their notifications" on public."notifications"
  using (((select auth.uid()) = "userId"));

alter policy "Users can read their notifications" on public."notifications"
  using (((select auth.uid()) = "userId"));

alter policy "Users can update their notifications" on public."notifications"
  using (((select auth.uid()) = "userId"))
  with check (((select auth.uid()) = "userId"));

alter policy "Users can delete their push tokens" on public."push_notification_tokens"
  using ((user_id = (select auth.uid())));

alter policy "Users can read their push tokens" on public."push_notification_tokens"
  using ((user_id = (select auth.uid())));

alter policy "Shops can create payment milestones" on public."service_payment_milestones"
  with check ((is_service_request_shop_or_admin(service_request_id) AND (created_by = (select auth.uid()))));

alter policy "Participants can create arrangement documents" on public."service_request_documents"
  with check ((can_access_service_request(service_request_id) AND (created_by = (select auth.uid()))));

alter policy "Participants can view arrangement members" on public."service_request_members"
  using (((user_id = (select auth.uid())) OR is_service_request_primary_participant(service_request_id)));

alter policy "Shops can create preparation checklists" on public."service_request_shop_checklists"
  with check ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Shops can read their preparation checklists" on public."service_request_shop_checklists"
  using ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Shops can update preparation checklists" on public."service_request_shop_checklists"
  using ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))))
  with check ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Users can unfollow shops" on public."shop_follows"
  using (((select auth.uid()) = "userId"));

alter policy "Users can follow shops" on public."shop_follows"
  with check (((select auth.uid()) = "userId"));

alter policy "Sellers can insert their own payments" on public."shop_payments"
  with check (((select auth.uid()) = "shopId"));

alter policy "Admins can read payments" on public."shop_payments"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['super_admin'::text, 'admin'::text]))))));

alter policy "Sellers can read their own payments" on public."shop_payments"
  using (((select auth.uid()) = "shopId"));

alter policy "Admins can update payments" on public."shop_payments"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['super_admin'::text, 'admin'::text]))))));

alter policy "Shops can delete their schedule events" on public."shop_schedule_events"
  using ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Shops can create their schedule events" on public."shop_schedule_events"
  with check ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Shops can read their schedule events" on public."shop_schedule_events"
  using ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Shops can update their schedule events" on public."shop_schedule_events"
  using ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))))
  with check ((((select auth.uid()) = shop_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = (select auth.uid())) AND (users.role = ANY (ARRAY['admin'::text, 'super_admin'::text])))))));

alter policy "Shop owners can view own withdrawals" on public."shop_withdrawals"
  using (("shopId" = (select auth.uid())));

alter policy "Users can insert support messages" on public."support_messages"
  with check (("userId" = (select auth.uid())));

alter policy "Admins can read support messages" on public."support_messages"
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))));

alter policy "Users can manage their blocks" on public."user_blocks"
  using (("blockerId" = (select auth.uid())));

alter policy "Users can see if they are blocked" on public."user_blocks"
  using (("blockedId" = (select auth.uid())));
