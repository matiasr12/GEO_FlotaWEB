// Página de inicio (/): no muestra nada, manda directo al dashboard.
import { redirect } from "next/navigation";

export default function Home() {
  redirect("/dashboard");
}
