"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";

// Loads Google Identity Services, renders Google's own button, and on a
// successful sign-in POSTs the id_token credential to our /api/auth/google
// route (which verifies it server-side and sets our usual session cookie).
// If NEXT_PUBLIC_GOOGLE_CLIENT_ID isn't set, this renders nothing — Google
// sign-in is optional, email/password still works without it.
export default function GoogleSignInButton() {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
  const router = useRouter();
  const buttonRef = useRef(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!clientId || !scriptReady || !window.google?.accounts?.id || !buttonRef.current) return;

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: async (response) => {
        setError("");
        try {
          const res = await fetch("/api/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken: response.credential }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data.error || "Google sign-in failed.");
            return;
          }
          router.push("/");
          router.refresh();
        } catch {
          setError("Couldn't reach the server. Is it running?");
        }
      },
    });

    window.google.accounts.id.renderButton(buttonRef.current, {
      theme: "outline",
      size: "large",
      width: 320,
      text: "continue_with",
    });
  }, [clientId, scriptReady, router]);

  if (!clientId) return null;

  return (
    <div className="google-signin">
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
      />
      <div className="auth-divider">
        <span>or</span>
      </div>
      <div ref={buttonRef} />
      {error && <div className="auth-error">{error}</div>}
    </div>
  );
}
