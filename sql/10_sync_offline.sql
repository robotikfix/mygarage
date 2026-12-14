-- 10 Owner→driver document sync manifest (v4.0). The offline-auth edge function signs this manifest into a
-- 24–48 h authorization the driver's phone verifies offline with Robotik Fix's public key.
begin;
create or replace function public.mg_driver_manifest() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('driver', auth.uid(), 'generated_at', now(),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('assignment_id', a.id, 'vehicle_id', a.vehicle_id, 'owner', a.owner,
        'vehicle', jsonb_build_object('name', v.name, 'plate', v.plate, 'make', v.make, 'model', v.model, 'year', v.year), 'offline_hours', a.offline_hours))
      from public.mg_assignments a join public.mg_fleet_vehicles v on v.id = a.vehicle_id where a.driver_user = auth.uid() and a.status = 'active'), '[]'),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'title', c.title, 'subject', c.subject, 'vehicle_id', c.vehicle_id,
        'version', c.version, 'path', c.storage_path, 'sha256', c.sha256, 'mime', c.mime, 'ref_no', c.ref_no, 'issuer', c.issuer, 'expires_on', c.expires_on, 'validity', c.validity))
      from public.mg_document_current c where c.status = 'active' and c.version is not null and c.share_with_drivers and
        ((c.subject = 'vehicle' and public.mg_is_assigned(c.vehicle_id)) or (c.subject = 'driver' and c.driver_user = auth.uid()))), '[]')) $$;
revoke execute on function public.mg_driver_manifest() from public, anon;
grant execute on function public.mg_driver_manifest() to authenticated;
commit;
