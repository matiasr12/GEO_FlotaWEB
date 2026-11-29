// El "guardia de la puerta": corre antes de cada página o petición. Si no
// hay sesión válida, manda al login; si la hay, la deja pasar y le alarga
// el tiempo antes de que venza.
import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify, SignJWT } from "jose";
import { EXP_COOKIE_NAME } from "@/lib/session-cookie";

const COOKIE_NAME = "geoflota_session";
const secret = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
const INACTIVITY_MINUTES = Number(process.env.SESSION_INACTIVITY_MINUTES ?? 15);

// Páginas que se pueden abrir sin haber iniciado sesión.
const RUTAS_PUBLICAS = ["/login", "/api/auth/login"];

// Consultas automáticas del panel (cada ~30 s): piden sesión válida pero
// NO la alargan. Si la alargaran, con la pestaña abierta la sesión nunca
// vencería por inactividad.
const RUTAS_SIN_RENOVAR = ["/api/alerts/pulso"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (RUTAS_PUBLICAS.some((r) => pathname.startsWith(r)) || pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return redirigirALogin(req);
  }

  try {
    const { payload } = await jwtVerify(token, secret);

    if (RUTAS_SIN_RENOVAR.includes(pathname)) {
      return NextResponse.next();
    }

    // Sesión deslizante: cada request autenticado dentro de la ventana de
    // inactividad renueva la expiración; si la ventana se venció, jwtVerify
    // ya lanzó excepción y cae al catch de abajo.
    const nuevaExpiracion = new Date(Date.now() + INACTIVITY_MINUTES * 60 * 1000);
    const nuevoToken = await new SignJWT(payload as Record<string, unknown>)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime(nuevaExpiracion)
      .sign(secret);

    const res = NextResponse.next();
    res.cookies.set(COOKIE_NAME, nuevoToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      expires: nuevaExpiracion,
      path: "/",
    });
    res.cookies.set(EXP_COOKIE_NAME, String(nuevaExpiracion.getTime()), {
      httpOnly: false,
      secure: true,
      sameSite: "strict",
      expires: nuevaExpiracion,
      path: "/",
    });
    return res;
  } catch {
    return redirigirALogin(req);
  }
}

// A una página la manda al login (y recuerda adónde iba); a una petición
// de la API le responde "no autenticado".
function redirigirALogin(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", req.nextUrl.pathname);
  const res = NextResponse.redirect(url);
  res.cookies.delete(COOKIE_NAME);
  res.cookies.delete(EXP_COOKIE_NAME);
  return res;
}

export const config = {
  // Las imágenes de /public (logos) quedan fuera del login: los correos al
  // titular cargan el logo desde el panel y el cliente de correo no tiene
  // sesión. /public no contiene nada sensible.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|jpeg|ico)$).*)"],
};
