-- 121 · Borra los pedidos de PRUEBA de Urbby (SBX-…), pedido del dueño el 28 dic 2026 al pasar a la credencial real.
-- Los pedidos de prueba nunca crearon ventas ni tocaron el stock; solo se borran los que no tienen venta ligada.
delete from urbby_pedidos
 where prueba = true
   and coalesce(numero,'') like 'SBX-%'
   and venta_id is null;
