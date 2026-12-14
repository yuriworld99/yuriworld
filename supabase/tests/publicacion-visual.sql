begin;
do $$begin
 if current_database() !~ '^etapa4[0-9]*$' or inet_server_addr() is not null then raise exception 'Solo base local de etapa 4 sobre socket';end if;
end$$;
-- Solo datos ficticios del fixture local, después de publicacion-db.cjs
insert into fanfic_escritores(user_id,bloqueado,restriccion,restringido_el)
 select id,true,'Spam reiterado',now() from profiles where id::text like '%3';
insert into fanfic_escritores(user_id) select id from profiles where id::text like '%2';
insert into fanfic_historias(autor_id,titulo,sinopsis,visibilidad,revision,ficha,etiquetas)
 select (select id from profiles where id::text like '%2'),'El jardín de las mareas',sinopsis,'pendiente','revision',ficha,etiquetas from fanfic_historias limit 1;
insert into fanfic_capitulos(historia_id,titulo,contenido,orden)
 select id,'Los recuerdos','Una historia de amor entre dos mujeres.',1 from fanfic_historias where visibilidad='pendiente';
insert into fanfic_historias(autor_id,titulo,sinopsis,ficha,etiquetas)
 select autor_id,'El último verano',sinopsis,ficha,etiquetas from fanfic_historias where programada is not null;
insert into fanfic_capitulos(historia_id,titulo,contenido,orden)
 select id,'La playa','Eva y Ana vuelven al mar.',1 from fanfic_historias where titulo='El último verano';

commit;
