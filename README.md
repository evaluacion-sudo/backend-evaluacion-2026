# backend-evaluacion-2026

## Correo de verificación

En desarrollo, `node app.js` carga `.env.development.local` y completa las variables faltantes desde `.env`. Deja comentadas las variables SMTP del archivo local si quieres usar la cuenta configurada en `.env`.

En AWS, define estas variables en el entorno del proceso del backend y guarda la contraseña en el gestor de secretos del servicio de despliegue. Inicia el backend con `npm start`.

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=cuenta@example.com
SMTP_PASS=<secreto SMTP>
SMTP_FROM=cuenta@example.com
```

Para Gmail, usa una [contraseña de aplicación de Google](https://support.google.com/mail/answer/185833). Si eliges [Amazon SES](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html), sustituye el servidor por el endpoint SMTP de la región, usa las credenciales SMTP de SES y configura un remitente verificado. El puerto 587 usa STARTTLS.
