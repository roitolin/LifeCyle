begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- A platform checkout uses its server-created Xendit claim as evidence even
-- when no shop payout account exists. Manual transfers still require a receiver.
alter table public.funeral_balance_payments
  drop constraint balance_payment_evidence,
  add constraint balance_payment_evidence check (
    (method = 'cash'
      and receiver_account_id is null
      and provider_reference_id is null)
    or
    (method in ('wallet', 'bank')
      and char_length(reference_number) between 6 and 100
      and (
        (provider_reference_id is null
          and receiver_account_id is not null
          and char_length(payer_name) between 2 and 120
          and proof_image_path is not null)
        or
        (provider_reference_id is not null
          and payer_name is null
          and proof_image_path is null
          and provider_status in ('creating', 'active', 'completed', 'expired')
          and char_length(provider_payment_method) between 2 and 100
          and provider_livemode = false
          and checkout_claim_id is not null)
      ))
  );

comment on constraint balance_payment_evidence on public.funeral_balance_payments is
  'Manual transfers need a shop receiver and private receipt. Platform Xendit payments use a server-created reference and checkout claim.';

commit;
