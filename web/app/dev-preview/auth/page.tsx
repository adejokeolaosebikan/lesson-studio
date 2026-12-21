import { notFound } from "next/navigation";
import AuthLayout from "@/app/(auth)/layout";
import AuthForm from "@/components/AuthForm";

// Development only: the sign-in page's look without signing out. (The real pages are /login and /signup.)
export default function AuthPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <AuthLayout>
      <AuthForm mode="signup" notice="Google sign-in didn't finish. Please try again." />
    </AuthLayout>
  );
}
