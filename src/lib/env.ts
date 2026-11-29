// Configuración del panel (claves, direcciones, contraseñas de la base).
// Se leen de variables de entorno y se revisa que estén bien antes de usarlas.
import { z } from "zod";

const envSchema = z.object({
  DAEMON_API_BASE_URL: z.string().url(),
  DAEMON_API_TOKEN: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  SESSION_INACTIVITY_MINUTES: z.coerce.number().default(15),
  // Secreta — se verifica server-side contra la API de Cloudflare.
  TURNSTILE_SECRET_KEY: z.string().min(1),
  // Pública (el widget la necesita en el navegador), pero se lee en
  // runtime y se le pasa al formulario como prop, en vez de usar
  // NEXT_PUBLIC_*: esas se incrustan en el build de GitHub Actions, donde
  // no existen las App Settings de Azure.
  TURNSTILE_SITE_KEY: z.string().min(1),
  AZURE_SQL_SERVER: z.string().min(1).optional(),
  AZURE_SQL_DATABASE: z.string().min(1).optional(),
  AZURE_SQL_USER: z.string().min(1).optional(),
  AZURE_SQL_PASSWORD: z.string().min(1).optional(),
  USE_MOCK_DATA: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  // Azure Communication Services Email (opcional): sin estas dos, las
  // solicitudes de privacidad se registran igual pero no se avisa por
  // correo al titular. Ver lib/email.ts.
  ACS_CONNECTION_STRING: z.string().min(1).optional(),
  ACS_SENDER_ADDRESS: z.string().email().optional(),
});

type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

// server-only: nunca importar este módulo desde un componente cliente.
//
// La validación es perezosa a propósito: `next build` importa las rutas
// API para recolectar sus metadatos, y en CI (GitHub Actions) esas
// variables todavía no existen (viven como App Settings de Azure, solo
// disponibles cuando el contenedor ya está corriendo). Si esto validara
// en el top-level del módulo, el build fallaría en CI aunque en producción
// las variables sí estén configuradas.
export function getEnv(): Env {
  if (!cached) {
    cached = envSchema.parse({
      DAEMON_API_BASE_URL: process.env.DAEMON_API_BASE_URL,
      DAEMON_API_TOKEN: process.env.DAEMON_API_TOKEN,
      SESSION_SECRET: process.env.SESSION_SECRET,
      SESSION_INACTIVITY_MINUTES: process.env.SESSION_INACTIVITY_MINUTES,
      TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
      TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
      AZURE_SQL_SERVER: process.env.AZURE_SQL_SERVER,
      AZURE_SQL_DATABASE: process.env.AZURE_SQL_DATABASE,
      AZURE_SQL_USER: process.env.AZURE_SQL_USER,
      AZURE_SQL_PASSWORD: process.env.AZURE_SQL_PASSWORD,
      USE_MOCK_DATA: process.env.USE_MOCK_DATA,
      ACS_CONNECTION_STRING: process.env.ACS_CONNECTION_STRING,
      ACS_SENDER_ADDRESS: process.env.ACS_SENDER_ADDRESS,
    });
  }
  return cached;
}
