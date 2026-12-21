"use client";

import { useRouter } from "next/navigation";

/** Starts the tour again: the tour opens on the home page when the address has ?tour=1. */
export default function TourAgainButton() {
  const router = useRouter();
  return (
    <button
      type="button" onClick={() => router.push("/?tour=1")}
      className="account-button"
    >
      Take the tour again
    </button>
  );
}
