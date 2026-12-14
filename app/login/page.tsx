import { login } from "@/app/actions/auth";
import AuthForm from "@/app/components/auth/AuthForm";
import { redirectIfAuthenticated } from "@/lib/authUser";

export default async function LoginPage() {
  await redirectIfAuthenticated();
  return (
    <AuthForm
      title="Login"
      submitLabel="Autenticar"
      pendingLabel="Autenticando..."
      action={login}
      alternative={{ question: "¿No tienes cuenta?", label: "Regístrate", href: "/signup" }}
    />
  );
}
