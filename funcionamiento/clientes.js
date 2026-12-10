// backend/funcionamiento/clientes.js
const express = require("express");
const router = express.Router();
const { db, ejecutarTransaccion } = require("../config/database");
const { verificarToken, verificarRol } = require("../config/auth");
const { registrarEvento } = require('./trazabilidad');

// -------------------------
// Crear nuevo cliente
// -------------------------
router.post('/', verificarToken, async (req, res) => {
  const { nombre, direccion, contacto, email, pedido_json, fotoId, latitud, longitud } = req.body;

  // Validamos campos obligatorios
  if (!nombre || !direccion || !contacto || !email || !pedido_json || !Array.isArray(pedido_json) || pedido_json.length === 0) {
    return res.status(400).json({
      mensaje: "Nombre, direccion, contacto, email y pedido_json (array no vacío) requeridos"
    });
  }

  // Validar email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ mensaje: "Email inválido" });
  }

  // Validar contacto chileno: +56 + exactamente 9 dígitos
  const telefonoRegex = /^\+56\d{9}$/;
  if (!telefonoRegex.test(contacto)) {
    return res.status(400).json({ 
      mensaje: "Teléfono debe ser +569xxxxxxxx (9 dígitos numéricos después de +56)" 
    });
  }

  // Validar dirección mínima
  if (direccion.length < 5) {
    return res.status(400).json({ mensaje: "Dirección muy corta" });
  }

  const pedidoItems = pedido_json.map(item => ({
    id: Number(item?.id),
    nombre: item?.nombre,
    cantidad: Number(item?.cantidad)
  }));
  if (pedidoItems.some(({ id, nombre, cantidad }) =>
    !nombre || !Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(cantidad) || cantidad <= 0
  )) {
    return res.status(400).json({ mensaje: "Cada producto debe tener una cantidad entera mayor que cero" });
  }

  try {
    const clienteId = await ejecutarTransaccion(async consultar => {
      const movimientosStock = [];
      // Bloquear productos en el mismo orden cuando se crean pedidos simultáneos.
      const itemsOrdenados = [...pedidoItems].sort((a, b) => a.id - b.id);
      for (const item of itemsOrdenados) {
        const [producto] = await consultar(
          'SELECT nombre, stock_disponible, unidad_medida FROM almacen WHERE id = ? FOR UPDATE',
          [item.id]
        );
        if (!producto || producto.stock_disponible < item.cantidad) {
          const error = new Error(`Stock insuficiente para ${producto?.nombre || item.nombre}`);
          error.status = 400;
          throw error;
        }
        const stockRestante = producto.stock_disponible - item.cantidad;
        await consultar('UPDATE almacen SET stock_disponible = ? WHERE id = ?', [stockRestante, item.id]);
        item.nombre = producto.nombre;
        movimientosStock.push({
          nombre: producto.nombre,
          cantidad: item.cantidad,
          unidad_medida: producto.unidad_medida,
          stock_anterior: producto.stock_disponible,
          stock_restante: stockRestante
        });
      }

      const result = await consultar(
        'INSERT INTO clientes (nombre, direccion, contacto, email, pedido, foto_id, latitud, longitud) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [nombre, direccion, contacto, email, JSON.stringify(pedidoItems), fotoId || null, latitud ?? null, longitud ?? null]
      );

      await registrarEvento({
        tipo: 'cliente_creado',
        descripcion: `Se registró al cliente ${nombre} y se descontaron del almacén los productos de su pedido`,
        actor: req.usuario || null,
        entidadTipo: 'cliente',
        entidadId: result.insertId,
        entidadNombre: nombre,
        detalle: { direccion, contacto, email, pedido: movimientosStock }
      }, consultar);
      return result.insertId;
    });

    res.status(201).json({
      id: clienteId,
      nombre,
      direccion,
      contacto,
      email,
      pedidoItems,
      fotoId: fotoId || null,
      latitud: latitud ?? null,
      longitud: longitud ?? null,
      mensaje: "Cliente creado correctamente con validaciones"
    });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ mensaje: error.message });
    console.error('Error POST cliente:', error);
    res.status(500).json({ mensaje: "Error al crear cliente" });
  }
});

// -------------------------
// Obtener todos los clientes
// -------------------------
router.get("/", (req, res) => {
  db.query(`
    SELECT c.*, u.email as transportista_email
    FROM clientes c
    LEFT JOIN usuarios u ON c.transportista_id = u.id
    ORDER BY c.id DESC
  `, (err, results) => {
    if (err) {
      return res.status(500).json({
        mensaje: "Error al obtener los clientes",
      });
    }
    res.json(results);
  });
});

// -------------------------
// Actualizar estado del cliente (solo avance irreversible a 'entregado')
// -------------------------
router.put("/:id/estado", verificarToken, (req, res) => {
  console.log("🔧 PUT /api/clientes/:id/estado - Versión actualizada");
  const clienteId = req.params.id;
  const { estado } = req.body || {};

  // Solo permitimos marcar como 'entregado'
  if (estado !== "entregado") {
    return res.status(400).json({ error: "Transición de estado no permitida" });
  }

  // Verificar estado actual
  db.query("SELECT estado FROM clientes WHERE id = ?", [clienteId], (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!results || results.length === 0) return res.status(404).json({ error: "Cliente no encontrado" });

    const estadoActual = results[0].estado;
    if (estadoActual === "entregado") {
      // Ya entregado, idempotente: responder 200 para no generar errores en UI
      return res.json({ id: Number(clienteId), estado: "entregado", yaEntregado: true });
    }

    db.query(
      "UPDATE clientes SET estado = 'entregado' WHERE id = ?",
      [clienteId],
      (updateErr) => {
        if (updateErr) return res.status(500).json({ error: updateErr.message });
        registrarEvento({
          tipo: 'cliente_entregado',
          descripcion: `Se marcó como entregado al cliente #${clienteId}`,
          actor: req.usuario || null,
          entidadTipo: 'cliente',
          entidadId: Number(clienteId),
          entidadNombre: `Cliente #${clienteId}`,
          detalle: { estado: 'entregado' }
        });
        res.json({ id: Number(clienteId), estado: "entregado" });
      }
    );
  });
});

// -------------------------
// Asignar transportista a un cliente
// -------------------------
router.put("/:id/transportista", verificarToken, async (req, res) => {
  const clienteId = req.params.id;
  const { transportista_id } = req.body;

  if (transportista_id === undefined) {
    return res.status(400).json({ error: "transportista_id es requerido" });
  }

  try {
    const asignado = await ejecutarTransaccion(async consultar => {
      const result = await consultar(
        "UPDATE clientes SET transportista_id = ? WHERE id = ?",
        [transportista_id, clienteId]
      );
      if (result.affectedRows === 0) return false;

      const [conductor] = await consultar("SELECT nombre FROM usuarios WHERE id = ?", [transportista_id]);
      await registrarEvento({
        tipo: 'transportista_asignado',
        descripcion: `Se asignó un transportista al cliente #${clienteId}`,
        actor: req.usuario || null,
        entidadTipo: 'cliente',
        entidadId: Number(clienteId),
        entidadNombre: `Cliente #${clienteId}`,
        detalle: { transportista_id: Number(transportista_id), transportista: conductor?.nombre || null }
      }, consultar);
      return true;
    });
    if (!asignado) return res.status(404).json({ error: "Cliente no encontrado" });
    res.json({ message: "Transportista asignado correctamente" });
  } catch (error) {
    console.error('Error al asignar transportista:', error);
    res.status(500).json({ error: "Error al asignar transportista" });
  }
});

// -------------------------
// Eliminar un cliente
// -------------------------
router.delete("/:id", verificarToken, (req, res) => {
  db.query("DELETE FROM clientes WHERE id = ?", [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(204).end();
  });
});

module.exports = router;
