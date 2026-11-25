import AuthForm from "@/components/AuthForm";
import { requireApproval } from "@/lib/config";

export const metadata = { title: "Sign up · Lesson Studio" };

export default function SignupPage() {
  return <AuthForm mode="signup" inviteOnly={requireApproval()} />;
}
