"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Browser-native speech-to-text using the Web Speech API
 * (SpeechRecognition / webkitSpeechRecognition). Free, no API key, no
 * backend cost. Gracefully renders nothing on browsers without support
 * (e.g. Firefox, most non-Chromium browsers).
 */
export default function MicButton({ onResult, disabled }) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      onResult?.(transcript, event.results[event.results.length - 1]?.isFinal);
    };

    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);

    recognitionRef.current = recognition;

    return () => {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      try {
        recognition.stop();
      } catch {
        /* ignore */
      }
    };
  }, [onResult]);

  function toggle() {
    const recognition = recognitionRef.current;
    if (!recognition || disabled) return;

    if (listening) {
      recognition.stop();
      setListening(false);
      return;
    }

    try {
      recognition.start();
      setListening(true);
    } catch {
      /* already started — ignore */
    }
  }

  if (!supported) return null;

  return (
    <button
      type="button"
      className={`mic-btn ${listening ? "listening" : ""}`}
      onClick={toggle}
      disabled={disabled}
      title={listening ? "Stop voice input" : "Speak your message"}
      aria-pressed={listening}
      aria-label={listening ? "Stop voice input" : "Start voice input"}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M12 14.5a3.5 3.5 0 0 0 3.5-3.5V5a3.5 3.5 0 0 0-7 0v6a3.5 3.5 0 0 0 3.5 3.5Z"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
      {listening && <span className="mic-pulse" />}
    </button>
  );
}
