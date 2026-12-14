grant select on public.fanfic_escritores to authenticated;
grant update (bloqueado) on public.fanfic_escritores to authenticated;
create policy fanfic_escritores_lectura_admin on public.fanfic_escritores for select to authenticated using ((select public.es_administrador()));
create policy fanfic_escritores_restriccion_admin on public.fanfic_escritores for update to authenticated using ((select public.es_administrador())) with check ((select public.es_administrador()));
