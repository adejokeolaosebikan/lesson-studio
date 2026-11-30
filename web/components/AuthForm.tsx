"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup, type AuthState } from "@/app/(auth)/actions";
import { MAX_NAME } from "@/lib/profile-name";

const field = "w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none focus:border-blue";

export default function AuthForm({ mode, inviteOnly = false }: { mode: "login" | "signup"; inviteOnly?: boolean }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? login : signup, null);
  const isLogin = mode === "login";

  return (
    <form action={action} className="grid gap-4">
      <div>
        <h1 className="text-2xl font-extrabold">{isLogin ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-muted">
          {isLogin
            ? "Log in to keep making lessons."
            : inviteOnly
              ? "Access is by invitation. You can sign up now and the owner will approve you."
              : "Make narrated micro-lesson videos from an idea."}
        </p>
      </div>

      {!isLogin && (
        <label className="grid gap-1.5 text-sm font-semibold">
          Your name
          <input name="name" type="text" autoComplete="name" required maxLength={MAX_NAME} placeholder="What should we call you?" className={field} />
          <span className="text-xs font-normal text-muted">Shown on your profile. You can change it later.</span>
        </label>
      )}
      <label className="grid gap-1.5 text-sm font-semibold">
        Email
        <input name="email" type="email" autoComplete="email" required className={field} />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        Password
        <input
          name="password" type="password" required minLength={isLogin ? undefined : 8}
          autoComplete={isLogin ? "current-password" : "new-password"} className={field}
        />
        {!isLogin && <span className="text-xs font-normal text-muted">At least 8 characters.</span>}
      </label>

      {state?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{state.error}</p>}
      {state?.message && <p role="status" className="rounded-2xl bg-blue-soft px-4 py-3 text-sm">{state.message}</p>}

      <button
        type="submit" disabled={pending}
        className="rounded-2xl bg-blue px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-deep disabled:opacity-60"
      >
        {pending ? "One moment…" : isLogin ? "Log in" : "Sign up"}
      </button>

      <p className="text-center text-sm text-muted">
        {isLogin ? "New here? " : "Already have an account? "}
        <Link href={isLogin ? "/signup" : "/login"} className="font-semibold text-blue hover:underline">
          {isLogin ? "Sign up" : "Log in"}
        </Link>
      </p>
    </form>
  );
}
