# backend-evaluacion-2026

## Correo de verificación

En desarrollo, `node app.js` carga `.env.development.local` y completa las variables faltantes desde `.env`. El código de verificación se envía por SMTP con Nodemailer y una clave SMTP de Brevo; no usa campañas ni la clave API v3.

En AWS, define estas variables en el entorno del proceso del backend y guarda `SMTP_PASS` en el gestor de secretos del servicio de despliegue. `SMTP_USER` debe ser el login SMTP que muestra Brevo y `SMTP_FROM` un remitente verificado. Inicia el backend con `npm start`.

```dotenv
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<login SMTP de Brevo>
SMTP_PASS=<clave SMTP de Brevo>
SMTP_FROM=cuenta-verificada@example.com
```
