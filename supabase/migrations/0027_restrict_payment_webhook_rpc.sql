-- 0027: Restrict process_payment_webhook_event to the trusted API.
--
-- 0024 granted EXECUTE to anon and authenticated because the API called this function in its
-- anonymous RPC context. The webhook signature is checked in the API, not in SQL, so anyone holding
-- the public Supabase key could call the RPC directly and record a "succeeded" payment with
-- signature_verified = true.
--
-- The API now calls it as service_role (DatabaseService.withPaymentWebhookContext).
-- Release order: deploy that API change first, then apply this migration.

begin;

revoke all on function public.process_payment_webhook_event(
  text, text, text, text, text, integer, integer, text, text, boolean, text
) from public, anon, authenticated;

grant execute on function public.process_payment_webhook_event(
  text, text, text, text, text, integer, integer, text, text, boolean, text
) to service_role;

commit;
