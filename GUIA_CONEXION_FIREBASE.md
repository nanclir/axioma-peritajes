# Guía de Conexión a Producción — Firebase (Google Cloud) para Plataforma PAJ / AHP

La Plataforma PAJ / AHP de **ACUMEN INGENIERÍA S.A.S.** funciona por defecto en **modo pruebas local** (`PAJ_STORAGE_MODE=local`, guardando temporalmente en `.paj-local-data/`), permitiendo validar todas las pantallas, el motor matemático, el video MP4 y la generación de informes PDF/Word/Excel/CSV/JSON en tu computador.

Cuando estés listo para abrir entrevistas a expertos externos en `https://www.acumeningenieria.com/decision-intelligence-lab/paj`, sigue estos 4 pasos:

## 1. Crear proyecto Firebase bajo la cuenta Google de ACUMEN
1. Ingresa a [Firebase Console](https://console.firebase.google.com/) con la cuenta Google Workspace de ACUMEN.
2. Crea un proyecto nuevo llamado **`acumen-paj-ahp`**.
3. En el menú lateral habilita:
   - **Firestore Database** (modo producción, región recomendada `us-central1` o `southamerica-east1`).
   - **Storage** (plan Blaze con capa gratuita mensual de 5 GB y alerta de presupuesto sugerida en \$5 USD).

## 2. Publicar Reglas de Seguridad (Privacidad Ley 1581 de 2012)
Este repositorio ya incluye las reglas endurecidas:
- [`firestore.rules`](./firestore.rules) — acceso exclusivo por propietario autenticado y bloqueo total de acceso público.
- [`storage.rules`](./storage.rules) — bucket privado para Hojas de Vida (PDF), pantallazos de evidencia (PNG) y videos MP4.

## 3. Generar Credenciales de Servidor (Firebase Admin SDK)
1. En Firebase Console → *Configuración del proyecto* → *Cuentas de servicio* → *Generar nueva clave privada* (descarga un JSON).
2. En **Vercel** (proyecto de `www.acumeningenieria.com`) → *Settings* → *Environment Variables*, configura:
   - `PAJ_STORAGE_MODE` = `firebase`
   - `FIREBASE_PROJECT_ID` = valor `project_id` del JSON
   - `FIREBASE_CLIENT_EMAIL` = valor `client_email` del JSON
   - `FIREBASE_PRIVATE_KEY` = valor `private_key` del JSON (conservando `\n`)
   - `FIREBASE_STORAGE_BUCKET` = `acumen-paj-ahp.firebasestorage.app` (o el nombre exacto que muestre Firebase Storage)

## 4. Desplegar en Producción
Haz `git push` a `main` en GitHub; Vercel compilará y publicará automáticamente `/decision-intelligence-lab` y `/decision-intelligence-lab/paj` conectados a Firebase.
