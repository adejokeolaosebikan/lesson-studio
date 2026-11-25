import AuthForm from "@/components/AuthForm";

export const metadata = { title: "Log in · Lesson Studio" };

export default function LoginPage() {
  return <AuthForm mode="login" />;
}
