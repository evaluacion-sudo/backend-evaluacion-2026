const express = require("express");
const router = express.Router();
const { db, ejecutarQuery } = require("../config/database");
const { verificarToken, verificarRol } = require("../config/auth");

const soloAdministrador = [verificarToken, verificarRol(["administrador"])];

router.get("/nombres", soloAdministrador, async (req, res) => {
  try {
    const conductores = await ejecutarQuery("SELECT id, email, nombre FROM usuarios WHERE rol = 'transportista' ORDER BY email");
    res.json(conductores);
  } catch (error) {
    console.error("Error al consultar nombres de conductores:", error);
    res.status(500).json({ error: "No se pudo cargar la lista de conductores" });
  }
});

router.patch("/:id/nombre", soloAdministrador, async (req, res) => {
  const nombre = typeof req.body?.nombre === "string" ? req.body.nombre.trim() : "";
  if (!nombre || nombre.length > 100) {
    return res.status(400).json({ error: "Ingresa un nombre de hasta 100 caracteres" });
  }

  try {
    const resultado = await ejecutarQuery(
      "UPDATE usuarios SET nombre = ? WHERE id = ? AND rol = 'transportista'",
      [nombre, req.params.id]
    );
    if (!resultado.affectedRows) return res.status(404).json({ error: "Conductor no encontrado" });
    res.json({ nombre });
  } catch (error) {
    console.error("Error al guardar nombre del conductor:", error);
    res.status(500).json({ error: "No se pudo guardar el nombre" });
  }
});

// GET - Obtener todos los transportistas
router.get("/", (req, res) => {
  db.query("SELECT id, email FROM usuarios WHERE rol = 'transportista'", (err, results) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

module.exports = router;
