import { signup } from "@/app/actions/auth";
import AuthForm from "@/app/components/auth/AuthForm";
import { redirectIfAuthenticated } from "@/lib/authUser";

export default async function SignupPage() {
  await redirectIfAuthenticated();
  return (
    <AuthForm
      title="Registro"
      submitLabel="Registrarse"
      pendingLabel="Registrando..."
      action={signup}
      alternative={{ question: "¿Ya tienes cuenta?", label: "Inicia sesión", href: "/login" }}
    />
  );
}
