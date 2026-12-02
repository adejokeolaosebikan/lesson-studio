"use client";

import { useRouter } from "next/navigation";

/** Starts the tour again: the tour opens on the home page when the address has ?tour=1. */
export default function TourAgainButton() {
  const router = useRouter();
  return (
    <button
      type="button" onClick={() => router.push("/?tour=1")}
      className="w-fit rounded-full border border-line px-4 py-2 text-sm font-semibold transition hover:bg-blue-soft"
    >
      Take the tour again
    </button>
  );
}
