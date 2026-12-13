-- Archived or unlinked files stay inaccessible to workspace users.
alter policy gate_pass_pdf_read on storage.objects to authenticated using (
 bucket_id='gate-passes' and (select public.is_member()) and (
 exists(select 1 from public.gate_pass_details g where g.pdf_storage_path=storage.objects.name)
 or exists(select 1 from public.inward_transactions t where 'inward/'||t.id||'.pdf'=storage.objects.name)
 ));
