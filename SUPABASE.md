# Guitarverse con PostgreSQL y cuentas propias

1. Si aún no existe gv_demo, ejecuta supabase/guitarverse_sin_auth.sql una sola vez en SQL Editor.
2. Ejecuta supabase/login_gv_demo.sql en el mismo proyecto. No requiere la migración anterior de Supabase Auth.
3. En Connect copia la URI PostgreSQL de Session pooler y coloca la contraseña de base de datos codificada para URL. Guarda en .env una línea como esta con tus valores reales.

    DATABASE_URL="postgresql://usuario:clave@host:5432/postgres?sslmode=verify-full"

La conexión debe confiar en el certificado del servidor. Usa una cuenta con permisos limitados al esquema gv_demo. No uses el prefijo PUBLIC_ ni compartas esta URI. Las dos variables públicas antiguas ya no se utilizan.

4. Reinicia con pnpm exec astro dev stop y pnpm exec astro dev --background. Abre /register. Al registrarte se inicia sesión inmediatamente sin verificar el correo. Tras cerrar sesión prueba /login. Las cuentas anteriores no se migran. Los perfiles sin contraseña quedan bloqueados y requieren recuperación administrativa previa verificación de identidad.
5. Para publicar en Vercel: importa el repositorio, usa el preset Astro (build `pnpm build`) y define `DATABASE_URL` en Project Settings → Environment Variables para Production, Preview y Development. No uses el prefijo `PUBLIC_`. El adaptador `@astrojs/vercel` genera las funciones serverless automáticamente. Vercel sirve por HTTPS. El límite de intentos es local a cada instancia. Para producción agrega verificación de correo, recuperación y límites compartidos.

Los presets de invitados siguen en IndexedDB. Exporta e importa JSON para transferirlos. Las IR personalizadas son locales. Los planes mensual y anual son de demostración sin cobros ni renovación automática. La sesión dura siete días.
